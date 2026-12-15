import type {
  LetterCode,
  LetterFormData,
  LetterRecord,
  LetterSettings,
  LetterTextBlocks,
  RtOfficial,
  SkLampiranRow,
} from '../types';

export interface LetterTypeDef {
  code: LetterCode;
  label: string;
  shortLabel: string;
  group: 'sk_pemohon' | 'sk_khusus' | 'resmi';
  description: string;
}

export const LETTER_TYPE_DEFS: LetterTypeDef[] = [
  {
    code: 'SK-KTP',
    label: 'Pengantar KTP',
    shortLabel: 'Pengantar KTP',
    group: 'sk_pemohon',
    description: 'Surat pengantar pembuatan, perpanjangan, atau perubahan KTP-el',
  },
  {
    code: 'SK-KK',
    label: 'Pengantar KK',
    shortLabel: 'Pengantar KK',
    group: 'sk_pemohon',
    description: 'Pengantar Kartu Keluarga beserta daftar anggota keluarga',
  },
  {
    code: 'SK-DOM',
    label: 'Keterangan Domisili',
    shortLabel: 'Domisili',
    group: 'sk_pemohon',
    description: 'Surat keterangan tempat tinggal warga di RT.01 / RW.05',
  },
  {
    code: 'SK-USAHA',
    label: 'Keterangan Usaha',
    shortLabel: 'Ket. Usaha',
    group: 'sk_pemohon',
    description: 'Surat keterangan kepemilikan dan lokasi usaha warga',
  },
  {
    code: 'SK-TM',
    label: 'Keterangan Tidak Mampu',
    shortLabel: 'SKTM',
    group: 'sk_pemohon',
    description: 'Surat keterangan kondisi ekonomi untuk beasiswa, bantuan, atau RS',
  },
  {
    code: 'SK-SKCK',
    label: 'Pengantar SKCK',
    shortLabel: 'Pengantar SKCK',
    group: 'sk_pemohon',
    description: 'Surat pengantar berkelakuan baik untuk pengurusan SKCK',
  },
  {
    code: 'SK-AHLI',
    label: 'Keterangan Ahli Waris',
    shortLabel: 'Ahli Waris',
    group: 'sk_khusus',
    description: 'Daftar ahli waris, 2 saksi, dan mengetahui Ketua RW & Lurah',
  },
  {
    code: 'SK-KEL',
    label: 'Keterangan Kelahiran / Kematian',
    shortLabel: 'Lahir / Mati',
    group: 'sk_khusus',
    description: 'Surat keterangan kelahiran anak atau keterangan kematian warga',
  },
  {
    code: 'UND',
    label: 'Undangan Rapat',
    shortLabel: 'Undangan',
    group: 'resmi',
    description: 'Surat undangan resmi pertemuan, rapat warga, atau kegiatan RT',
  },
  {
    code: 'PMB',
    label: 'Pemberitahuan / Pengumuman',
    shortLabel: 'Pengumuman',
    group: 'resmi',
    description: 'Surat pemberitahuan atau pengumuman resmi untuk warga',
  },
  {
    code: 'SK-KEP',
    label: 'Surat Keputusan (SK)',
    shortLabel: 'SK Ketua RT',
    group: 'resmi',
    description: 'Surat Keputusan penetapan pengurus RT atau panitia beserta lampiran',
  },
];

export const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const DAYS_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export const ROMAN_MONTHS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
];

export const DIKTUM_ORDINALS = [
  'KESATU',
  'KEDUA',
  'KETIGA',
  'KEEMPAT',
  'KELIMA',
  'KEENAM',
  'KETUJUH',
  'KEDELAPAN',
  'KESEMBILAN',
  'KESEPULUH',
];

export function getDiktumLabel(index: number): string {
  return DIKTUM_ORDINALS[index] || `KE-${index + 1}`;
}

export const DEFAULT_KOTA_MALANG_LOGO =
  '/assets/aistudio/Logo_Kota_Malang_color__1__d067ffff.png';

export const DEFAULT_RT01_LOGO =
  '/assets/aistudio/500309821_1300971965363211_2221899409798109426_n__1__55125c15.png';

export function createDefaultLetterSettings(): LetterSettings {
  return {
    kop: {
      logoLeftUrl: DEFAULT_KOTA_MALANG_LOGO,
      logoRightUrl: DEFAULT_RT01_LOGO,
      line1: 'RUKUN TETANGGA 01 RUKUN WARGA 05',
      line2: 'KELURAHAN DINOYO KEC. LOWOKWARU',
      line3: 'KOTA MALANG',
      motto: 'MOTTO : Gotong Royong, Kekeluargaan, dan Kebersamaan',
      bottomMarginMm: 4,
    },
    regionTag: 'RT.01/RW.05',
    cityName: 'Malang',
    ketuaName: '',
    sekretarisName: '',
    ketuaSignatureUrl: '',
    sekretarisSignatureUrl: '',
    stampImageUrl: '',
    ketuaPlacement: { offsetX: 0, offsetY: 0, scale: 100 },
    sekretarisPlacement: { offsetX: 0, offsetY: 0, scale: 100 },
    stampPlacement: { offsetX: 0, offsetY: 0, scale: 100 },
    startNumberByYear: {},
  };
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function extractDateParts(isoDate: string): {
  year: number;
  month: number;
  day: number;
  romanMonth: string;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) {
    const now = new Date();
    const m = now.getMonth() + 1;
    return {
      year: now.getFullYear(),
      month: m,
      day: now.getDate(),
      romanMonth: ROMAN_MONTHS[m - 1] || 'I',
    };
  }
  const year = Number(match[1]);
  const month = Math.min(12, Math.max(1, Number(match[2])));
  const day = Math.min(31, Math.max(1, Number(match[3])));
  return {
    year,
    month,
    day,
    romanMonth: ROMAN_MONTHS[month - 1] || 'I',
  };
}

export function formatLetterDateId(isoDate: string): string {
  if (!isoDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const monthName = MONTHS_ID[month - 1];
  if (!monthName) return isoDate;
  return `${day} ${monthName} ${year}`;
}

export function getIndonesianDayName(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return '';
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(dt.getTime())) return '';
  return DAYS_ID[dt.getDay()] || '';
}

export function formatIndonesianDayDate(isoDate: string): string {
  const dayName = getIndonesianDayName(isoDate);
  const dateText = formatLetterDateId(isoDate);
  if (!dayName) return dateText;
  return `${dayName}, ${dateText}`;
}

export function formatLetterNumber(
  seqNumber: number | null,
  code: LetterCode,
  letterDate: string,
  regionTag = 'RT.01/RW.05'
): string {
  const { year, romanMonth } = extractDateParts(letterDate);
  const seqPart = seqNumber !== null && seqNumber > 0 ? String(seqNumber) : '[Otomatis saat disimpan]';
  return `${seqPart} / ${code} / ${regionTag} / ${romanMonth} / ${year}`;
}

export function getLetterDocumentTitle(data: LetterFormData): string {
  switch (data.code) {
    case 'SK-KTP':
      return 'SURAT PENGANTAR KTP';
    case 'SK-KK':
      return 'SURAT PENGANTAR KARTU KELUARGA';
    case 'SK-DOM':
      return 'SURAT KETERANGAN DOMISILI';
    case 'SK-USAHA':
      return 'SURAT KETERANGAN USAHA';
    case 'SK-TM':
      return 'SURAT KETERANGAN TIDAK MAMPU';
    case 'SK-AHLI':
      return 'SURAT KETERANGAN AHLI WARIS';
    case 'SK-KEL':
      return data.kelSubType === 'kematian'
        ? 'SURAT KETERANGAN KEMATIAN'
        : 'SURAT KETERANGAN KELAHIRAN';
    case 'SK-SKCK':
      return 'SURAT PENGANTAR SKCK';
    case 'UND':
      return 'UNDANGAN';
    case 'PMB':
      return 'PEMBERITAHUAN / PENGUMUMAN';
    case 'SK-KEP':
      return 'SURAT KEPUTUSAN';
  }
}

export function hasCommonApplicantBlock(code: LetterCode): boolean {
  return (
    code === 'SK-KTP' ||
    code === 'SK-KK' ||
    code === 'SK-DOM' ||
    code === 'SK-USAHA' ||
    code === 'SK-TM' ||
    code === 'SK-SKCK'
  );
}

export function getLetterTypeLabel(code: LetterCode): string {
  return LETTER_TYPE_DEFS.find((d) => d.code === code)?.label || code;
}

export function formatRupiahDigits(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '0';
  return Number(digits).toLocaleString('id-ID');
}

export function sanitizeDigits16(val: string): string {
  return (val || '').replace(/\D/g, '').slice(0, 16);
}

export function isValid16Digits(val: string): boolean {
  return /^\d{16}$/.test((val || '').trim());
}

export function createDefaultPengurusLampiran(): SkLampiranRow[] {
  const roles = [
    'Ketua',
    'Wakil Ketua',
    'Sekretaris',
    'Bendahara',
    'Seksi Keamanan',
    'Seksi Kebersihan/Lingkungan',
    'Seksi Sosial',
    'Seksi Humas',
    'Seksi Pemuda',
  ];
  return roles.map((jabatan, idx) => ({
    id: `lamp-${idx + 1}`,
    jabatan,
    nama: '',
  }));
}

export function buildPengurusSkPreset(
  masaBakti = '2026 – 2029',
  perda = 'Peraturan Daerah Kota Malang tentang Lembaga Kemasyarakatan Kelurahan',
  tanggalBerlaku = ''
): Pick<
  LetterFormData,
  | 'skTemplate'
  | 'skTentang'
  | 'skMasaBakti'
  | 'skPerda'
  | 'skMenimbang'
  | 'skMengingat'
  | 'skDiktum'
  | 'skTanggalBerlaku'
  | 'skLampiranMembers'
> {
  const effectiveLabel = tanggalBerlaku
    ? formatLetterDateId(tanggalBerlaku)
    : 'tanggal ditetapkan';
  return {
    skTemplate: 'pengurus',
    skTentang: `Penetapan Susunan Pengurus RT.01 RW.05 Masa Bakti ${masaBakti}`,
    skMasaBakti: masaBakti,
    skPerda: perda,
    skMenimbang: [
      'bahwa untuk kelancaran pelayanan dan kegiatan warga perlu dibentuk pengurus RT.01 RW.05;',
      'bahwa nama-nama dalam lampiran keputusan ini dipandang mampu dan bersedia menjalankan tugas sebagai pengurus.',
    ],
    skMengingat: [
      'Peraturan Menteri Dalam Negeri Nomor 18 Tahun 2018 tentang Lembaga Kemasyarakatan Desa dan Lembaga Adat Desa;',
      `${perda || '[Peraturan Daerah tentang RT/RW]'}.`,
    ],
    skDiktum: [
      {
        id: 'dik-1',
        text: `Menetapkan susunan pengurus RT.01 RW.05 masa bakti ${masaBakti} sebagaimana tercantum dalam lampiran.`,
      },
      {
        id: 'dik-2',
        text: 'Pengurus bertugas melayani administrasi warga, menjaga kerukunan dan keamanan lingkungan, serta menggerakkan gotong royong.',
      },
      {
        id: 'dik-3',
        text: 'Pengurus bertanggung jawab kepada warga melalui musyawarah RT.',
      },
      {
        id: 'dik-4',
        text: `Keputusan ini berlaku sejak ${effectiveLabel}. Apabila terdapat kekeliruan, akan diperbaiki sebagaimana mestinya.`,
      },
    ],
    skTanggalBerlaku: tanggalBerlaku || getTodayIsoDate(),
    skLampiranMembers: createDefaultPengurusLampiran(),
  };
}

export function createDefaultLetterFormData(
  code: LetterCode,
  settings: LetterSettings,
  officials: RtOfficial[] = []
): LetterFormData {
  const today = getTodayIsoDate();
  const ketuaFromOfficials =
    officials.find((o) => /ketua\s*rt/i.test(o.position))?.name ||
    officials.find((o) => /^ketua$/i.test(o.position.trim()))?.name ||
    '';
  const sekretarisFromOfficials =
    officials.find((o) => /sekretaris/i.test(o.position))?.name || '';

  const pengurusPreset = buildPengurusSkPreset('2026 – 2029', 'Peraturan Wali Kota / Daerah Kota Malang tentang RT dan RW', today);

  return {
    code,
    letterDate: today,
    signatureMode: 'manual', // Pilihan (b) Kosongkan sebagai pilihan bawaan
    ketuaName: settings.ketuaName || ketuaFromOfficials,
    sekretarisName: settings.sekretarisName || sekretarisFromOfficials,
    sekretarisTitle: 'Sekretaris',

    applicant: {
      fullName: '',
      nik: '',
      noKk: '',
      birthPlaceDate: '',
      gender: 'Laki-laki',
      religion: 'Islam',
      maritalStatus: 'Kawin',
      occupation: '',
      nationality: 'Indonesia',
      address: 'RT.01 RW.05 Kel. Dinoyo, Kec. Lowokwaru, Kota Malang',
    },

    ktpRequestType: 'Baru',

    kkRequestType: 'KK Baru',
    kkNotes: '',
    kkMembers: [{ id: 'kk-1', name: '', nik: '', relation: 'Kepala Keluarga' }],

    domOriginAddress: '',
    domSince: '',

    businessName: '',
    businessType: '',
    businessAddress: '',
    businessYear: String(new Date().getFullYear()),

    monthlyIncome: '',
    dependentsCount: '1',
    beneficiaryName: '',
    beneficiaryRelation: '',

    purpose: '',

    ahliDeceasedName: '',
    ahliDeceasedNik: '',
    ahliDeceasedAddress: '',
    ahliDeathDate: today,
    ahliDeathPlace: 'Malang',
    heirs: [{ id: 'heir-1', name: '', nik: '', age: '', relation: 'Anak Kandung' }],
    witness1Name: '',
    witness2Name: '',

    kelSubType: 'kelahiran',
    childName: '',
    childGender: 'laki-laki',
    birthDay: getIndonesianDayName(today),
    birthDate: today,
    birthTime: '08.00',
    birthPlace: 'Malang',
    childOrder: '1',
    fatherName: '',
    fatherNik: '',
    motherName: '',
    motherNik: '',
    birthAddress: 'RT.01 RW.05 Kel. Dinoyo, Kec. Lowokwaru, Kota Malang',
    birthReporterName: '',

    deathDeceasedName: '',
    deathDeceasedNik: '',
    deathDeceasedAge: '',
    deathAddress: 'RT.01 RW.05 Kel. Dinoyo, Kec. Lowokwaru, Kota Malang',
    deathDay: getIndonesianDayName(today),
    deathDate: today,
    deathTime: '06.00',
    deathPlace: 'Malang',
    deathCause: '',
    burialPlace: 'TPU Kelurahan Dinoyo',
    deathReporterName: '',
    deathReporterRelation: '',

    undSubject: 'Rapat Rutin Warga RT.01 RW.05',
    undRecipient: 'Warga RT.01 RW.05',
    undDayDate: formatIndonesianDayDate(today),
    undTime: '19.30',
    undHost: '-',
    undPlace: 'Balai Warga RT.01 RW.05',
    undEvent: 'Musyawarah & Koordinasi Warga',
    undIncludePaperlessNote: true,
    undPaperlessNote: 'Ini adalah pengganti undangan berbentuk kertas.',

    pmbSubject: '',
    pmbRecipient: 'Seluruh Warga RT.01 RW.05',
    pmbBody: '',
    pmbEffectiveDate: '',

    ...pengurusPreset,
    skTanggalMusyawarah: today,
    skTempatMusyawarah: 'Balai Warga RT.01 RW.05 Dinoyo',

    isCustomText: false,
    customTextBlocks: undefined,
  };
}

export function generateDefaultBodyBlocks(data: LetterFormData): LetterTextBlocks {
  const val = (s: string | undefined, fallback: string) =>
    s && s.trim() ? s.trim() : fallback;

  if (data.code === 'SK-KTP') {
    return {
      openingText:
        'Yang bertanda tangan di bawah ini, Pengurus RT.01 RW.05 Kelurahan Dinoyo, Kecamatan Lowokwaru, Kota Malang, menerangkan bahwa:',
      bodyParagraphs: [
        `Orang tersebut adalah benar warga kami yang berdomisili di alamat di atas. Surat pengantar ini diberikan untuk keperluan pengurusan **KTP elektronik (${data.ktpRequestType})**. Kami mohon pihak yang berwenang dapat membantu proses selanjutnya.`,
      ],
      closingText:
        'Demikian surat ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
    };
  }

  if (data.code === 'SK-KK') {
    return {
      openingText:
        'Yang bertanda tangan di bawah ini, Pengurus RT.01 RW.05 Kelurahan Dinoyo, Kecamatan Lowokwaru, Kota Malang, menerangkan bahwa:',
      bodyParagraphs: [
        `Orang tersebut adalah benar warga kami. Surat pengantar ini diberikan untuk keperluan pengurusan **Kartu Keluarga (${data.kkRequestType})** dengan keterangan: ${val(data.kkNotes, '-')}.`,
      ],
      closingText:
        'Demikian surat ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
    };
  }

  if (data.code === 'SK-DOM') {
    return {
      openingText:
        'Yang bertanda tangan di bawah ini, Pengurus RT.01 RW.05 Kelurahan Dinoyo, Kecamatan Lowokwaru, Kota Malang, menerangkan bahwa:',
      bodyParagraphs: [
        `Orang tersebut benar berdomisili di ${val(data.applicant.address, '[alamat domisili]')}, wilayah RT.01 RW.05 Kelurahan Dinoyo, sejak ${val(data.domSince, '[tinggal sejak]')}. Alamat sesuai KTP: ${val(data.domOriginAddress, '[alamat asal]')}. Surat keterangan ini dibuat untuk keperluan **${val(data.purpose, '[keperluan]')}**.`,
      ],
      closingText:
        'Demikian surat ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
    };
  }

  if (data.code === 'SK-USAHA') {
    return {
      openingText:
        'Yang bertanda tangan di bawah ini, Pengurus RT.01 RW.05 Kelurahan Dinoyo, Kecamatan Lowokwaru, Kota Malang, menerangkan bahwa:',
      bodyParagraphs: [
        `Orang tersebut benar warga kami dan memiliki usaha **${val(data.businessName, '[nama usaha]')}** di bidang ${val(data.businessType, '[jenis usaha]')}, beralamat di ${val(data.businessAddress, '[alamat usaha]')}, yang berjalan sejak tahun ${val(data.businessYear, '[tahun berdiri]')}. Surat keterangan ini dibuat untuk keperluan **${val(data.purpose, '[keperluan]')}**.`,
      ],
      closingText:
        'Demikian surat ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
    };
  }

  if (data.code === 'SK-TM') {
    const incomeText = formatRupiahDigits(data.monthlyIncome);
    const beneficiaryClause = data.beneficiaryName.trim()
      ? ` atas nama ${data.beneficiaryName.trim()}${data.beneficiaryRelation.trim() ? ` (${data.beneficiaryRelation.trim()})` : ''}`
      : ' atas nama yang bersangkutan';
    return {
      openingText:
        'Yang bertanda tangan di bawah ini, Pengurus RT.01 RW.05 Kelurahan Dinoyo, Kecamatan Lowokwaru, Kota Malang, menerangkan bahwa:',
      bodyParagraphs: [
        `Berdasarkan pengamatan dan data yang ada pada kami, orang tersebut benar warga kami yang tergolong **keluarga kurang mampu**, dengan penghasilan sekitar Rp${incomeText} per bulan dan tanggungan ${val(data.dependentsCount, '0')} orang. Surat keterangan ini dibuat untuk keperluan **${val(data.purpose, '[keperluan]')}**${beneficiaryClause}.`,
      ],
      closingText:
        'Demikian surat ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
    };
  }

  if (data.code === 'SK-SKCK') {
    return {
      openingText:
        'Yang bertanda tangan di bawah ini, Pengurus RT.01 RW.05 Kelurahan Dinoyo, Kecamatan Lowokwaru, Kota Malang, menerangkan bahwa:',
      bodyParagraphs: [
        `Orang tersebut benar warga kami. Sepanjang pengetahuan kami, yang bersangkutan berkelakuan baik dalam kehidupan bermasyarakat di lingkungan RT.01 RW.05. Surat pengantar ini diberikan untuk pengurusan **Surat Keterangan Catatan Kepolisian (SKCK)** guna keperluan **${val(data.purpose, '[keperluan]')}**.`,
      ],
      closingText:
        'Demikian surat ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
    };
  }

  if (data.code === 'SK-AHLI') {
    return {
      openingText: `Yang bertanda tangan di bawah ini, Pengurus RT.01 RW.05 Kelurahan Dinoyo, menerangkan bahwa **${val(data.ahliDeceasedName, '[nama almarhum]')}** (NIK ${val(data.ahliDeceasedNik, '[NIK]')}), semasa hidup beralamat di ${val(data.ahliDeceasedAddress, '[alamat]')}, telah meninggal dunia pada ${val(formatLetterDateId(data.ahliDeathDate), '[tanggal meninggal]')} di ${val(data.ahliDeathPlace, '[tempat meninggal]')}.`,
      bodyParagraphs: [
        'Berdasarkan keterangan keluarga dan saksi, yang bersangkutan meninggalkan ahli waris sebagai berikut:',
        `Surat keterangan ini dibuat untuk keperluan **${val(data.purpose, '[keperluan]')}**. Keterangan ini didasarkan pada pernyataan keluarga, yang bertanggung jawab atas kebenarannya.`,
      ],
      closingText:
        'Demikian surat ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
    };
  }

  if (data.code === 'SK-KEL') {
    if (data.kelSubType === 'kematian') {
      return {
        openingText: `Yang bertanda tangan di bawah ini, Pengurus RT.01 RW.05 Kelurahan Dinoyo, menerangkan bahwa **${val(data.deathDeceasedName, '[nama almarhum]')}** (NIK ${val(data.deathDeceasedNik, '[NIK]')}), umur ${val(data.deathDeceasedAge, '[umur]')} tahun, beralamat di ${val(data.deathAddress, '[alamat]')}, telah meninggal dunia pada hari ${val(data.deathDay, '[hari]')}, tanggal ${val(formatLetterDateId(data.deathDate), '[tanggal]')}, pukul ${val(data.deathTime, '[jam]')} WIB, di ${val(data.deathPlace, '[tempat]')}, disebabkan ${val(data.deathCause, '[penyebab]')}, dan dimakamkan di ${val(data.burialPlace, '[tempat pemakaman]')}. Keterangan ini berdasarkan laporan ${val(data.deathReporterName, '[pelapor]')} (${val(data.deathReporterRelation, '[hubungan]')}).`,
        bodyParagraphs: [],
        closingText:
          'Demikian surat ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
      };
    }
    return {
      openingText: `Yang bertanda tangan di bawah ini, Pengurus RT.01 RW.05 Kelurahan Dinoyo, menerangkan bahwa pada hari ${val(data.birthDay, '[hari]')}, tanggal ${val(formatLetterDateId(data.birthDate), '[tanggal]')}, pukul ${val(data.birthTime, '[jam]')} WIB, di ${val(data.birthPlace, '[tempat lahir]')}, telah lahir seorang anak ${data.childGender} bernama **${val(data.childName, '[nama anak]')}**, anak ke-${val(data.childOrder, '[ke-]')} dari pasangan ${val(data.fatherName, '[nama ayah]')} (NIK ${val(data.fatherNik, '[NIK ayah]')}) dan ${val(data.motherName, '[nama ibu]')} (NIK ${val(data.motherNik, '[NIK ibu]')}), beralamat di ${val(data.birthAddress, '[alamat]')}. Keterangan ini berdasarkan laporan ${val(data.birthReporterName, '[pelapor]')}.`,
      bodyParagraphs: [],
      closingText:
        'Demikian surat ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
    };
  }

  if (data.code === 'UND') {
    return {
      openingText:
        'Salam silaturahmi kami sampaikan, semoga kita senantiasa dalam lindungan dan ridho Allah Azza Wajalla. Aamiin.',
      bodyParagraphs: [
        `Kami mengharapkan kehadiran Bapak/Ibu/Saudara dalam acara ${val(data.undSubject, '[perihal]')} yang diselenggarakan pada:`,
      ],
      closingText:
        'Demikian undangan ini kami sampaikan. Atas perhatian dan kebersamaannya, kami haturkan terima kasih.',
      extraNote: data.undIncludePaperlessNote
        ? val(data.undPaperlessNote, 'Ini adalah pengganti undangan berbentuk kertas.')
        : '',
    };
  }

  if (data.code === 'PMB') {
    const bodyLines = data.pmbBody.trim()
      ? data.pmbBody
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter(Boolean)
      : ['[Isi pengumuman]'];
    const effectiveLine = data.pmbEffectiveDate.trim()
      ? `Pemberitahuan ini berlaku mulai tanggal ${formatLetterDateId(data.pmbEffectiveDate)}.`
      : '';
    return {
      openingText: `Dengan hormat, bersama ini kami beritahukan kepada seluruh warga mengenai **${val(data.pmbSubject, '[perihal]')}**, sebagai berikut:`,
      bodyParagraphs: effectiveLine ? [...bodyLines, effectiveLine] : bodyLines,
      closingText:
        'Demikian pemberitahuan ini kami sampaikan untuk diketahui dan dilaksanakan bersama. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.',
    };
  }

  // SK-KEP
  return {
    openingText: `Hasil musyawarah warga pada tanggal ${val(formatLetterDateId(data.skTanggalMusyawarah), '[tanggal musyawarah]')} di ${val(data.skTempatMusyawarah, '[tempat musyawarah]')}`,
    bodyParagraphs: [],
    closingText: '',
  };
}

export function getEffectiveTextBlocks(data: LetterFormData): LetterTextBlocks {
  if (data.isCustomText && data.customTextBlocks) {
    return data.customTextBlocks;
  }
  return generateDefaultBodyBlocks(data);
}

export interface InlineRun {
  text: string;
  bold: boolean;
  italic: boolean;
}

export function parseInlineFormatting(input: string): InlineRun[] {
  const runs: InlineRun[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIdx) {
      runs.push({ text: input.slice(lastIdx, match.index), bold: false, italic: false });
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push({ text: token.slice(2, -2), bold: true, italic: false });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push({ text: token.slice(1, -1), bold: false, italic: true });
    } else {
      runs.push({ text: token, bold: false, italic: false });
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < input.length) {
    runs.push({ text: input.slice(lastIdx), bold: false, italic: false });
  }
  return runs.length > 0 ? runs : [{ text: input, bold: false, italic: false }];
}

export function stripFormattingMarkers(input: string): string {
  return input.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1');
}

export interface KeyValueRow {
  label: string;
  value: string;
}

export type MixedTextSegment =
  | { type: 'paragraph'; text: string }
  | { type: 'kv'; rows: KeyValueRow[] };

function parseKeyValueLine(line: string): KeyValueRow | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  // Find first colon that is not sandwiched between digits (e.g. "07:30")
  let searchFrom = 0;
  let colonIdx = -1;
  while (searchFrom < trimmed.length) {
    const idx = trimmed.indexOf(':', searchFrom);
    if (idx <= 0) break;
    const prevChar = trimmed[idx - 1];
    const nextChar = trimmed[idx + 1] || '';
    if (/\d/.test(prevChar) && /\d/.test(nextChar)) {
      searchFrom = idx + 1;
      continue;
    }
    colonIdx = idx;
    break;
  }
  if (colonIdx <= 0) return null;

  const rawLabel = trimmed.slice(0, colonIdx).trim();
  const rawValue = trimmed.slice(colonIdx + 1).trim();
  if (!rawLabel || !rawValue) return null;
  if (rawValue.startsWith('//')) return null; // avoid URLs like https://

  const cleanLabel = stripFormattingMarkers(rawLabel).trim();
  const cleanValue = stripFormattingMarkers(rawValue).trim();
  if (!cleanLabel || cleanLabel.length > 40) return null;
  if (!cleanValue) return null;

  return { label: rawLabel, value: rawValue };
}

/**
 * Splits a multi-line text block into prose paragraphs and aligned `Label : Value` tables.
 * Key-value table mode triggers when at least 2 consecutive lines match `Label : Value`
 * so ordinary prose sentences with a colon remain unaffected.
 */
export function splitMixedKeyValueBlocks(text: string): MixedTextSegment[] {
  const rawLines = (text || '').split(/\r?\n/);
  const segments: MixedTextSegment[] = [];
  let proseBuffer: string[] = [];
  let kvBuffer: KeyValueRow[] = [];

  const flushProse = () => {
    if (proseBuffer.length === 0) return;
    const joined = proseBuffer.join('\n').trim();
    if (joined) {
      segments.push({ type: 'paragraph', text: joined });
    }
    proseBuffer = [];
  };

  const flushKv = () => {
    if (kvBuffer.length === 0) return;
    if (kvBuffer.length >= 2) {
      flushProse();
      segments.push({ type: 'kv', rows: kvBuffer });
    } else {
      // Single isolated `Label : Value` line stays normal prose
      for (const row of kvBuffer) {
        proseBuffer.push(`${row.label} : ${row.value}`);
      }
    }
    kvBuffer = [];
  };

  for (const line of rawLines) {
    const parsed = parseKeyValueLine(line);
    if (parsed) {
      kvBuffer.push(parsed);
    } else {
      flushKv();
      proseBuffer.push(line);
    }
  }
  flushKv();
  flushProse();

  return segments;
}

const safeTrim = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export function validateLetterForm(data: LetterFormData): string[] {
  const errors: string[] = [];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(safeTrim(data.letterDate))) {
    errors.push('Tanggal surat harus dipilih dengan format yang valid.');
  }

  const applicant = (data.applicant || {}) as Partial<LetterFormData['applicant']>;
  if (hasCommonApplicantBlock(data.code)) {
    if (!safeTrim(applicant.fullName)) {
      errors.push('Nama Lengkap pemohon wajib diisi.');
    }
    if (!isValid16Digits(safeTrim(applicant.nik))) {
      errors.push('NIK pemohon harus tepat 16 digit angka.');
    }
    if (!isValid16Digits(safeTrim(applicant.noKk))) {
      errors.push('No. KK pemohon harus tepat 16 digit angka.');
    }
    if (!safeTrim(applicant.birthPlaceDate)) {
      errors.push('Tempat/Tanggal Lahir pemohon wajib diisi.');
    }
    if (!safeTrim(applicant.occupation)) {
      errors.push('Pekerjaan pemohon wajib diisi.');
    }
    if (!safeTrim(applicant.address)) {
      errors.push('Alamat pemohon wajib diisi.');
    }
  }

  if (data.code === 'SK-KK') {
    const kkMembers = Array.isArray(data.kkMembers) ? data.kkMembers : [];
    if (kkMembers.length === 0) {
      errors.push('Minimal masukkan 1 anggota keluarga pada tabel.');
    }
    kkMembers.forEach((m, idx) => {
      if (!safeTrim(m?.name)) {
        errors.push(`Nama anggota keluarga baris ke-${idx + 1} wajib diisi.`);
      }
      if (!isValid16Digits(safeTrim(m?.nik))) {
        errors.push(`NIK anggota keluarga baris ke-${idx + 1} harus tepat 16 digit angka.`);
      }
    });
  }

  if (data.code === 'SK-DOM') {
    if (!safeTrim(data.domOriginAddress)) errors.push('Alamat asal (sesuai KTP) wajib diisi.');
    if (!safeTrim(data.domSince)) errors.push('Keterangan tinggal sejak kapan wajib diisi.');
    if (!safeTrim(data.purpose)) errors.push('Keperluan surat domisili wajib diisi.');
  }

  if (data.code === 'SK-USAHA') {
    if (!safeTrim(data.businessName)) errors.push('Nama usaha wajib diisi.');
    if (!safeTrim(data.businessType)) errors.push('Jenis/bidang usaha wajib diisi.');
    if (!safeTrim(data.businessAddress)) errors.push('Alamat usaha wajib diisi.');
    if (!safeTrim(data.businessYear)) errors.push('Tahun berdiri usaha wajib diisi.');
    if (!safeTrim(data.purpose)) errors.push('Keperluan surat usaha wajib diisi.');
  }

  if (data.code === 'SK-TM') {
    if (!safeTrim(data.monthlyIncome)) errors.push('Perkiraan penghasilan per bulan wajib diisi.');
    if (!safeTrim(data.dependentsCount)) errors.push('Jumlah tanggungan wajib diisi.');
    if (!safeTrim(data.purpose)) errors.push('Keperluan SKTM wajib diisi.');
  }

  if (data.code === 'SK-SKCK') {
    if (!safeTrim(data.purpose)) errors.push('Keperluan pengurusan SKCK wajib diisi.');
  }

  if (data.code === 'SK-AHLI') {
    const heirs = Array.isArray(data.heirs) ? data.heirs : [];
    if (!safeTrim(data.ahliDeceasedName)) errors.push('Nama almarhum/almarhumah wajib diisi.');
    if (!isValid16Digits(safeTrim(data.ahliDeceasedNik))) {
      errors.push('NIK almarhum/almarhumah harus tepat 16 digit angka.');
    }
    if (!safeTrim(data.ahliDeceasedAddress)) errors.push('Alamat almarhum/almarhumah wajib diisi.');
    if (!safeTrim(data.ahliDeathDate)) errors.push('Tanggal meninggal wajib diisi.');
    if (!safeTrim(data.ahliDeathPlace)) errors.push('Tempat meninggal wajib diisi.');
    if (heirs.length === 0) {
      errors.push('Minimal masukkan 1 ahli waris dalam tabel.');
    }
    heirs.forEach((h, idx) => {
      if (!safeTrim(h?.name)) errors.push(`Nama ahli waris baris ke-${idx + 1} wajib diisi.`);
      if (!isValid16Digits(safeTrim(h?.nik))) {
        errors.push(`NIK ahli waris baris ke-${idx + 1} harus tepat 16 digit angka.`);
      }
    });
    if (!safeTrim(data.purpose)) errors.push('Keperluan surat ahli waris wajib diisi.');
    if (!safeTrim(data.witness1Name) || !safeTrim(data.witness2Name)) {
      errors.push('Nama Saksi 1 dan Saksi 2 wajib diisi.');
    }
  }

  if (data.code === 'SK-KEL') {
    if (data.kelSubType === 'kelahiran') {
      if (!safeTrim(data.childName)) errors.push('Nama anak wajib diisi.');
      if (!safeTrim(data.fatherName)) errors.push('Nama ayah wajib diisi.');
      if (!isValid16Digits(safeTrim(data.fatherNik))) errors.push('NIK ayah harus tepat 16 digit angka.');
      if (!safeTrim(data.motherName)) errors.push('Nama ibu wajib diisi.');
      if (!isValid16Digits(safeTrim(data.motherNik))) errors.push('NIK ibu harus tepat 16 digit angka.');
      if (!safeTrim(data.birthAddress)) errors.push('Alamat keluarga wajib diisi.');
      if (!safeTrim(data.birthReporterName)) errors.push('Nama pelapor wajib diisi.');
    } else {
      if (!safeTrim(data.deathDeceasedName)) errors.push('Nama almarhum/almarhumah wajib diisi.');
      if (!isValid16Digits(safeTrim(data.deathDeceasedNik))) {
        errors.push('NIK almarhum/almarhumah harus tepat 16 digit angka.');
      }
      if (!safeTrim(data.deathDeceasedAge)) errors.push('Umur almarhum/almarhumah wajib diisi.');
      if (!safeTrim(data.deathAddress)) errors.push('Alamat almarhum/almarhumah wajib diisi.');
      if (!safeTrim(data.deathCause)) errors.push('Penyebab meninggal wajib diisi.');
      if (!safeTrim(data.burialPlace)) errors.push('Tempat pemakaman wajib diisi.');
      if (!safeTrim(data.deathReporterName)) errors.push('Nama pelapor wajib diisi.');
    }
  }

  if (data.code === 'UND') {
    if (!safeTrim(data.undSubject)) errors.push('Perihal undangan wajib diisi.');
    if (!safeTrim(data.undRecipient)) errors.push('Penerima undangan wajib diisi.');
    if (!safeTrim(data.undDayDate)) errors.push('Hari/tanggal acara wajib diisi.');
    if (!safeTrim(data.undPlace)) errors.push('Tempat acara wajib diisi.');
    if (!safeTrim(data.undEvent)) errors.push('Nama acara wajib diisi.');
  }

  if (data.code === 'PMB') {
    if (!safeTrim(data.pmbSubject)) errors.push('Perihal pemberitahuan wajib diisi.');
    if (!safeTrim(data.pmbRecipient)) errors.push('Penerima pemberitahuan wajib diisi.');
    if (!safeTrim(data.pmbBody)) errors.push('Isi pengumuman wajib diisi.');
  }

  if (data.code === 'SK-KEP') {
    const menimbang = Array.isArray(data.skMenimbang) ? data.skMenimbang : [];
    const mengingat = Array.isArray(data.skMengingat) ? data.skMengingat : [];
    const diktum = Array.isArray(data.skDiktum) ? data.skDiktum : [];
    if (!safeTrim(data.skTentang)) errors.push('Judul "Tentang" SK wajib diisi.');
    if (menimbang.filter((x) => safeTrim(x)).length === 0) {
      errors.push('Minimal isi 1 poin Menimbang.');
    }
    if (mengingat.filter((x) => safeTrim(x)).length === 0) {
      errors.push('Minimal isi 1 poin Mengingat.');
    }
    if (diktum.filter((x) => safeTrim(x?.text)).length === 0) {
      errors.push('Minimal isi 1 poin Diktum Menetapkan.');
    }
  }

  return errors;
}

export function deriveApplicantSummary(data: LetterFormData): string {
  if (hasCommonApplicantBlock(data.code)) {
    return safeTrim(data.applicant?.fullName) || '-';
  }
  if (data.code === 'SK-AHLI') {
    return `Alm. ${safeTrim(data.ahliDeceasedName) || '-'}`;
  }
  if (data.code === 'SK-KEL') {
    return data.kelSubType === 'kematian'
      ? `Alm. ${safeTrim(data.deathDeceasedName) || '-'}`
      : `Kelahiran: ${safeTrim(data.childName) || '-'}`;
  }
  if (data.code === 'UND') {
    return `${safeTrim(data.undSubject) || 'Undangan'} (${safeTrim(data.undRecipient) || 'Warga'})`;
  }
  if (data.code === 'PMB') {
    return safeTrim(data.pmbSubject) || 'Pengumuman Warga';
  }
  return safeTrim(data.skTentang) || 'Surat Keputusan RT';
}

export function derivePrimaryNik(data: LetterFormData): string | undefined {
  if (hasCommonApplicantBlock(data.code)) return safeTrim(data.applicant?.nik) || undefined;
  if (data.code === 'SK-AHLI') return safeTrim(data.ahliDeceasedNik) || undefined;
  if (data.code === 'SK-KEL') {
    return data.kelSubType === 'kematian'
      ? safeTrim(data.deathDeceasedNik) || undefined
      : safeTrim(data.fatherNik) || undefined;
  }
  return undefined;
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportLettersToCsv(letters: LetterRecord[]): void {
  const headers = [
    'Nomor Urut',
    'Nomor Surat',
    'Status',
    'Tanggal Surat',
    'Kode Surat',
    'Jenis Surat',
    'Nama Pemohon / Perihal',
    'NIK Utama',
    'No. KK',
    'Ketua RT',
    'Penanda Tangan 2',
    'Dibuat Oleh',
    'Dibuat Pada',
    'Alasan Batal',
  ];

  const rows = letters.map((l) => {
    const signer2Title = (l.formData.sekretarisTitle || 'Sekretaris').trim();
    const signer2Display =
      signer2Title && signer2Title.toLowerCase() !== 'sekretaris'
        ? `${l.formData.sekretarisName} (${signer2Title})`
        : l.formData.sekretarisName;
    return [
      String(l.seqNumber),
      l.letterNumber,
      l.status === 'cancelled' ? 'Dibatalkan' : 'Aktif',
      l.formData.letterDate,
      l.code,
      getLetterTypeLabel(l.code),
      l.applicantSummary,
      l.primaryNik || '',
      hasCommonApplicantBlock(l.code) ? l.formData.applicant.noKk : '',
      l.formData.ketuaName,
      signer2Display,
      l.createdBy,
      l.createdAt,
      l.cancelledReason || '',
    ];
  });

  const csvLines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(';'));
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Arsip_Surat_RT01_RW05_${getTodayIsoDate()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
