import type { AuthUser, PengurusPermission } from '../types';

export const ALL_PENGURUS_PERMISSIONS: PengurusPermission[] = [
  'input_kas',
  'kelola_divisi',
  'alert_prioritas',
  'kelola_notulen',
  'tambah_agenda',
  'surat_undangan',
  'buat_berita',
  'kelola_usulan',
  'kelola_notifikasi',
  'edit_hero',
  'edit_pengurus',
  'kelola_pkk',
];

export const PENGURUS_PERMISSION_OPTIONS: Array<{
  id: PengurusPermission;
  label: string;
  hint: string;
}> = [
  {
    id: 'input_kas',
    label: 'Laporan Kas Divisi',
    hint: 'Catat, ubah & hapus laporan kas bulanan',
  },
  {
    id: 'kelola_divisi',
    label: 'Divisi Kas',
    hint: 'Kelola divisi, anggaran & urutan kas',
  },
  {
    id: 'alert_prioritas',
    label: 'Alert & Satgas',
    hint: 'Siarkan alert darurat & atur nomor Satgas',
  },
  {
    id: 'kelola_notulen',
    label: 'Notulen Rapat',
    hint: 'Catat, edit & hapus notulen rapat',
  },
  {
    id: 'tambah_agenda',
    label: 'Agenda & Hadir',
    hint: 'Kelola jadwal kegiatan & daftar hadir',
  },
  {
    id: 'surat_undangan',
    label: 'Generator Surat',
    hint: 'Buat surat keterangan, undangan, SK, arsip & TTD/stempel',
  },
  {
    id: 'buat_berita',
    label: 'Berita RT',
    hint: 'Terbitkan, edit & hapus berita warga',
  },
  {
    id: 'kelola_usulan',
    label: 'Usulan Warga',
    hint: 'Tindak lanjut, edit & hapus usulan',
  },
  {
    id: 'kelola_notifikasi',
    label: 'Notifikasi',
    hint: 'Lihat & hapus riwayat notifikasi',
  },
  {
    id: 'edit_hero',
    label: 'Edit Hero',
    hint: 'Ubah judul, CTA & gambar utama portal',
  },
  {
    id: 'edit_pengurus',
    label: 'Jajaran Pengurus',
    hint: 'Kelola profil & urutan pengurus/koordinator',
  },
  {
    id: 'kelola_pkk',
    label: 'Pengurus PKK',
    hint: 'Kelola susunan pengurus inti, Sie. (seksi) & anggota PKK',
  },
];

export const PENGURUS_ROLE_PRESETS: Array<{
  id: string;
  label: string;
  permissions: PengurusPermission[];
}> = [
  {
    id: 'all',
    label: 'Semua Role',
    permissions: [...ALL_PENGURUS_PERMISSIONS],
  },
  {
    id: 'bendahara',
    label: 'Bendahara',
    permissions: ['input_kas', 'kelola_divisi', 'kelola_notifikasi'],
  },
  {
    id: 'sekretaris',
    label: 'Sekretaris',
    permissions: ['surat_undangan', 'kelola_notulen', 'tambah_agenda', 'buat_berita', 'kelola_pkk'],
  },
  {
    id: 'satgas',
    label: 'Satgas / Keamanan',
    permissions: ['alert_prioritas', 'kelola_usulan', 'kelola_notifikasi'],
  },
  {
    id: 'humas',
    label: 'Humas & Publikasi',
    permissions: ['buat_berita', 'tambah_agenda', 'edit_hero', 'edit_pengurus', 'kelola_pkk'],
  },
];

const VALID_PERM_SET = new Set<string>(ALL_PENGURUS_PERMISSIONS);

export function normalizePermissions(raw: unknown): PengurusPermission[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const deduped: PengurusPermission[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_PERM_SET.has(item)) {
      const typed = item as PengurusPermission;
      if (!deduped.includes(typed)) {
        deduped.push(typed);
      }
    }
  }
  return deduped;
}

export function getEffectivePermissions(user: Pick<AuthUser, 'role' | 'permissions'>): PengurusPermission[] {
  if (user.role === 'superadmin') {
    return [...ALL_PENGURUS_PERMISSIONS];
  }
  if (!Array.isArray(user.permissions)) {
    // Backward compatibility for legacy pengurus accounts created without granular role list
    return [...ALL_PENGURUS_PERMISSIONS];
  }
  return user.permissions;
}

export function userHasPermission(
  user: Pick<AuthUser, 'role' | 'permissions'>,
  permission: PengurusPermission
): boolean {
  if (user.role === 'superadmin') return true;
  if (!Array.isArray(user.permissions)) return true;
  return user.permissions.includes(permission);
}

export function formatPermissionSummary(user: Pick<AuthUser, 'role' | 'permissions'>): string {
  if (user.role === 'superadmin') return 'Superadmin (Akses Penuh)';
  const perms = getEffectivePermissions(user);
  if (perms.length >= ALL_PENGURUS_PERMISSIONS.length) {
    return `Pengurus RT · Semua Role (${perms.length})`;
  }
  if (perms.length === 0) {
    return 'Pengurus RT · Tanpa Role';
  }
  const labelMap = new Map(PENGURUS_PERMISSION_OPTIONS.map((o) => [o.id, o.label]));
  const labels = perms.map((p) => labelMap.get(p) || p);
  if (labels.length <= 3) {
    return labels.join(', ');
  }
  return `${labels.slice(0, 2).join(', ')} +${labels.length - 2} lainnya`;
}
