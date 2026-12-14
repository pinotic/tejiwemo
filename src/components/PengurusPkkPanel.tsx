import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Pencil,
  Search,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useMemo, useState } from 'react';
import { authFetch } from '../lib/auth';
import { compressImageFile } from '../lib/imageUpload';
import type { PkkGroup, PkkMember } from '../types';

interface PengurusPkkPanelProps {
  regionCode?: string;
  pkkMembers: PkkMember[];
}

export type CanonicalPkkCategory = 'inti' | 'sie' | 'anggota';

export const PKK_GROUP_META: Array<{
  id: CanonicalPkkCategory;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  quickPositions: string[];
}> = [
  {
    id: 'inti',
    label: 'Pengurus Inti PKK',
    shortLabel: 'Inti PKK',
    description: 'Ketua, Wakil Ketua, Sekretaris & Bendahara TP PKK',
    badgeClass: 'bg-teal-50 text-teal-900 border-teal-200',
    quickPositions: ['Ketua PKK', 'Wakil Ketua PKK', 'Sekretaris PKK', 'Bendahara PKK'],
  },
  {
    id: 'sie',
    label: 'Sie. / Seksi PKK (Isi Sendiri Nama Sie.)',
    shortLabel: 'Sie.',
    description: 'Kelompok Sie. sesuai kebutuhan PKK RT (misal: Sie. Kesehatan, Sie. Keagamaan)',
    badgeClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    quickPositions: ['Koordinator Sie.', 'Ketua Sie.', 'Sekretaris Sie.', 'Anggota Sie.'],
  },
  {
    id: 'anggota',
    label: 'Anggota & Kader PKK Lainnya',
    shortLabel: 'Anggota',
    description: 'Kader Dasawisma atau anggota aktif di luar Sie.',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
    quickPositions: ['Ketua Dasawisma', 'Kader PKK', 'Anggota PKK'],
  },
];

export const DEFAULT_SIE_SUGGESTIONS: string[] = [
  'Sie. Keagamaan',
  'Sie. Sosial & Gotong Royong',
  'Sie. Pendidikan & Keterampilan',
  'Sie. Kesehatan & Posyandu',
  'Sie. Kebersihan & Lingkungan',
  'Sie. Ekonomi & Koperasi',
  'Sie. Pangan & Konsumsi',
  'Sie. Humas & Dokumentasi',
];

const LEGACY_POKJA_FALLBACK: Record<string, string> = {
  pokja1: 'Sie. I',
  pokja2: 'Sie. II',
  pokja3: 'Sie. III',
  pokja4: 'Sie. IV',
};

export function resolvePkkMemberSection(member: PkkMember): {
  category: CanonicalPkkCategory;
  sieName?: string;
  badgeLabel: string;
  groupTitle: string;
  badgeClass: string;
  description: string;
} {
  if (member.group === 'inti') {
    const meta = PKK_GROUP_META[0];
    return {
      category: 'inti',
      badgeLabel: meta.shortLabel,
      groupTitle: meta.label,
      badgeClass: meta.badgeClass,
      description: meta.description,
    };
  }

  if (member.group === 'sie' || member.group in LEGACY_POKJA_FALLBACK) {
    const sieName =
      (member.sieName || '').trim() ||
      LEGACY_POKJA_FALLBACK[member.group] ||
      'Sie. Umum';
    const meta = PKK_GROUP_META[1];
    return {
      category: 'sie',
      sieName,
      badgeLabel: sieName,
      groupTitle: sieName,
      badgeClass: meta.badgeClass,
      description: 'Seksi kerja & pelaksana kegiatan PKK',
    };
  }

  const meta = PKK_GROUP_META[2];
  return {
    category: 'anggota',
    badgeLabel: meta.shortLabel,
    groupTitle: meta.label,
    badgeClass: meta.badgeClass,
    description: meta.description,
  };
}

function getGroupMeta(category: CanonicalPkkCategory) {
  return PKK_GROUP_META.find((g) => g.id === category) || PKK_GROUP_META[2];
}

export function PengurusPkkPanel({
  regionCode = 'RT 01 / RW 05',
  pkkMembers,
}: PengurusPkkPanelProps) {
  const [filterKey, setFilterKey] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Add form state
  const [newGroup, setNewGroup] = useState<CanonicalPkkCategory>('inti');
  const [newSieName, setNewSieName] = useState('');
  const [newName, setNewName] = useState('');
  const [newPosition, setNewPosition] = useState('');
  const [newNote, setNewNote] = useState('');
  const [newPhoto, setNewPhoto] = useState('');

  // Edit inline state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editGroup, setEditGroup] = useState<CanonicalPkkCategory>('inti');
  const [editSieName, setEditSieName] = useState('');
  const [editName, setEditName] = useState('');
  const [editPosition, setEditPosition] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editPhoto, setEditPhoto] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState<'new' | 'edit' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Distinct Sie. names currently used by saved PKK members (in order of appearance)
  const existingSieList = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const m of pkkMembers) {
      const resolved = resolvePkkMemberSection(m);
      if (resolved.category === 'sie' && resolved.sieName) {
        const key = resolved.sieName.toLowerCase();
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { label: resolved.sieName, count: 1 });
        }
      }
    }
    return Array.from(map.entries()).map(([key, val]) => ({
      key,
      label: val.label,
      count: val.count,
    }));
  }, [pkkMembers]);

  // Suggestions combine existing custom Sie. names first, then common presets
  const sieSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ label: string; isExisting: boolean }> = [];
    for (const item of existingSieList) {
      if (!seen.has(item.key)) {
        seen.add(item.key);
        list.push({ label: item.label, isExisting: true });
      }
    }
    for (const preset of DEFAULT_SIE_SUGGESTIONS) {
      const k = preset.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        list.push({ label: preset, isExisting: false });
      }
    }
    return list;
  }, [existingSieList]);

  const countsByCategory = useMemo(() => {
    let inti = 0;
    let sie = 0;
    let anggota = 0;
    for (const m of pkkMembers) {
      const resolved = resolvePkkMemberSection(m);
      if (resolved.category === 'inti') inti += 1;
      else if (resolved.category === 'sie') sie += 1;
      else anggota += 1;
    }
    return { all: pkkMembers.length, inti, sie, anggota };
  }, [pkkMembers]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pkkMembers.filter((m) => {
      const resolved = resolvePkkMemberSection(m);
      if (filterKey === 'inti' && resolved.category !== 'inti') return false;
      if (filterKey === 'sie' && resolved.category !== 'sie') return false;
      if (filterKey === 'anggota' && resolved.category !== 'anggota') return false;
      if (filterKey.startsWith('sie:')) {
        const targetSie = filterKey.slice(4);
        if (resolved.category !== 'sie' || (resolved.sieName || '').toLowerCase() !== targetSie) {
          return false;
        }
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.position.toLowerCase().includes(q) ||
        (resolved.sieName || '').toLowerCase().includes(q) ||
        (m.note || '').toLowerCase().includes(q)
      );
    });
  }, [pkkMembers, filterKey, searchQuery]);

  const handlePhotoUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'new' | 'edit'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingTarget(target);
    setFeedback(null);
    try {
      const { dataUrl } = await compressImageFile(file, 'avatar');
      if (target === 'new') {
        setNewPhoto(dataUrl);
      } else {
        setEditPhoto(dataUrl);
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses foto profil.',
      });
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPosition.trim()) return;
    if (newGroup === 'sie' && !newSieName.trim()) {
      setFeedback({
        kind: 'err',
        text: 'Silakan isi nama Sie. terlebih dahulu (misal: Sie. Kesehatan).',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/pkk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          position: newPosition.trim(),
          group: newGroup as PkkGroup,
          sieName: newGroup === 'sie' ? newSieName.trim() : undefined,
          note: newNote.trim(),
          photoUrl: newPhoto.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string; member?: PkkMember };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menambah pengurus PKK.');
      }
      setNewName('');
      setNewPosition('');
      setNewNote('');
      setNewPhoto('');
      // Keep newSieName filled when adding multiple members to the same Sie. for faster input!
      setFeedback({
        kind: 'ok',
        text: `"${data.member?.name}" (${data.member?.position}) berhasil ditambahkan ke data PKK.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambah pengurus PKK.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (member: PkkMember) => {
    const resolved = resolvePkkMemberSection(member);
    setEditingId(member.id);
    setEditGroup(resolved.category);
    setEditSieName(resolved.sieName || '');
    setEditName(member.name);
    setEditPosition(member.position);
    setEditNote(member.note || '');
    setEditPhoto(member.photoUrl || '');
    setConfirmDeleteId(null);
    setFeedback(null);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingId || !editName.trim() || !editPosition.trim()) return;
    if (editGroup === 'sie' && !editSieName.trim()) {
      setFeedback({
        kind: 'err',
        text: 'Nama Sie. wajib diisi.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/pkk/${editingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          position: editPosition.trim(),
          group: editGroup as PkkGroup,
          sieName: editGroup === 'sie' ? editSieName.trim() : '',
          note: editNote.trim(),
          photoUrl: editPhoto.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string; member?: PkkMember };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memperbarui pengurus PKK.');
      }
      setEditingId(null);
      setFeedback({
        kind: 'ok',
        text: `Data "${data.member?.name}" berhasil diperbarui.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui pengurus PKK.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/pkk/${id}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menghapus data pengurus PKK.');
      }
      setConfirmDeleteId(null);
      if (editingId === id) setEditingId(null);
      setFeedback({
        kind: 'ok',
        text: 'Data anggota PKK berhasil dihapus.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus data pengurus PKK.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleMove = async (memberId: string, delta: -1 | 1) => {
    const index = pkkMembers.findIndex((m) => m.id === memberId);
    if (index === -1) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= pkkMembers.length) return;
    const nextOrder = [...pkkMembers];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIdx, 0, moved);

    setReordering(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/pkk/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderedIds: nextOrder.map((m) => m.id) }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Gagal mengubah urutan PKK.');
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah urutan PKK.',
      });
    } finally {
      setReordering(false);
    }
  };

  const selectedGroupMeta = getGroupMeta(newGroup);

  return (
    <div className="p-5 sm:p-6 space-y-6">
      {feedback && (
        <div
          className={`p-3 text-xs rounded-lg border flex items-center gap-2 ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.kind === 'ok' && (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: PKK Roster List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                Susunan Pengurus &amp; Kader PKK {regionCode} ({pkkMembers.length})
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Tampil otomatis pada halaman warga <strong>/struktur</strong> tab <strong>Pengurus PKK</strong>.
              </p>
            </div>
          </div>

          {/* Search & Group Filter */}
          <div className="space-y-2.5">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, jabatan, atau Sie. PKK..."
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setFilterKey('all')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors ${
                  filterKey === 'all'
                    ? 'bg-emerald-800 text-white border-emerald-800'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Semua ({countsByCategory.all})
              </button>
              <button
                type="button"
                onClick={() => setFilterKey('inti')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors ${
                  filterKey === 'inti'
                    ? 'bg-emerald-800 text-white border-emerald-800'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Inti PKK ({countsByCategory.inti})
              </button>
              <button
                type="button"
                onClick={() => setFilterKey('sie')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors ${
                  filterKey === 'sie'
                    ? 'bg-emerald-800 text-white border-emerald-800'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Semua Sie. ({countsByCategory.sie})
              </button>
              {existingSieList.map((sieItem) => {
                const key = `sie:${sieItem.key}`;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilterKey(key)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors ${
                      filterKey === key
                        ? 'bg-teal-800 text-white border-teal-800'
                        : 'bg-teal-50/70 text-teal-900 border-teal-200 hover:bg-teal-100/70'
                    }`}
                  >
                    {sieItem.label} ({sieItem.count})
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setFilterKey('anggota')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors ${
                  filterKey === 'anggota'
                    ? 'bg-emerald-800 text-white border-emerald-800'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Anggota ({countsByCategory.anggota})
              </button>
            </div>
          </div>

          {filteredMembers.length === 0 ? (
            <div className="py-10 px-4 text-center bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
              {pkkMembers.length === 0
                ? 'Belum ada data pengurus PKK. Gunakan formulir di samping untuk menambahkan.'
                : 'Tidak ada data PKK yang cocok dengan filter/pencarian.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-4 bg-white">
              {filteredMembers.map((member) => {
                const isEditing = editingId === member.id;
                const isConfirmingDel = confirmDeleteId === member.id;
                const resolved = resolvePkkMemberSection(member);
                const fullIndex = pkkMembers.findIndex((m) => m.id === member.id);

                if (isEditing) {
                  return (
                    <form
                      key={member.id}
                      onSubmit={handleSaveEdit}
                      className="py-3.5 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <select
                          value={editGroup}
                          onChange={(e) => setEditGroup(e.target.value as CanonicalPkkCategory)}
                          aria-label="Kelompok PKK"
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                        >
                          {PKK_GROUP_META.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.label}
                            </option>
                          ))}
                        </select>

                        {editGroup === 'sie' ? (
                          <input
                            type="text"
                            required
                            list="pkk-sie-options-list"
                            value={editSieName}
                            onChange={(e) => setEditSieName(e.target.value)}
                            placeholder="Nama Sie. (misal: Sie. Kesehatan)"
                            className="px-2.5 py-1.5 text-xs border border-emerald-300 bg-emerald-50/40 rounded-lg"
                          />
                        ) : (
                          <input
                            type="text"
                            required
                            value={editPosition}
                            onChange={(e) => setEditPosition(e.target.value)}
                            placeholder="Jabatan"
                            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                          />
                        )}

                        {editGroup === 'sie' && (
                          <input
                            type="text"
                            required
                            value={editPosition}
                            onChange={(e) => setEditPosition(e.target.value)}
                            placeholder="Jabatan (misal: Koordinator / Anggota)"
                            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                          />
                        )}

                        <input
                          type="text"
                          required
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Nama Lengkap"
                          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />

                        <input
                          type="text"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="Keterangan / Tugas (opsional)"
                          className={`px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg ${
                            editGroup === 'sie' ? 'sm:col-span-2' : ''
                          }`}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        {editPhoto ? (
                          <img
                            src={editPhoto}
                            alt="Pratinjau foto"
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-[10px] font-semibold text-teal-800 shrink-0">
                            Inisial
                          </div>
                        )}
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer transition-colors">
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {uploadingTarget === 'edit' ? 'Memproses...' : 'Upload Foto'}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={uploadingTarget === 'edit'}
                            onChange={(e) => handlePhotoUpload(e, 'edit')}
                            className="sr-only"
                          />
                        </label>
                        {editPhoto && (
                          <button
                            type="button"
                            onClick={() => setEditPhoto('')}
                            className="px-2 py-1.5 text-xs text-slate-600 hover:text-red-700"
                          >
                            Hapus Foto
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={submitting || uploadingTarget === 'edit'}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg"
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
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
                    key={member.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-slate-400 w-5 shrink-0 tabular-nums">
                        #{fullIndex + 1}
                      </span>
                      {member.photoUrl ? (
                        <img
                          src={member.photoUrl}
                          alt={member.name}
                          className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 font-display text-xs font-bold flex items-center justify-center shrink-0">
                          {member.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {member.name}
                          </span>
                          <span
                            className={`text-[10px] font-medium px-1.5 py-0.5 rounded border shrink-0 max-w-[140px] truncate ${resolved.badgeClass}`}
                          >
                            {resolved.badgeLabel}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {member.position}
                          {member.note ? ` · ${member.note}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={fullIndex <= 0 || reordering}
                        onClick={() => handleMove(member.id, -1)}
                        aria-label={`Naikkan ${member.name}`}
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 rounded-lg disabled:opacity-30"
                      >
                        <ArrowUp className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={fullIndex === pkkMembers.length - 1 || reordering}
                        onClick={() => handleMove(member.id, 1)}
                        aria-label={`Turunkan ${member.name}`}
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 rounded-lg disabled:opacity-30"
                      >
                        <ArrowDown className="w-3 h-3" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => startEdit(member)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg ml-0.5"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        <span className="hidden sm:inline">Edit</span>
                      </button>

                      {isConfirmingDel ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleDelete(member.id)}
                            className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded"
                          >
                            Ya
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(member.id)}
                          aria-label={`Hapus ${member.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Add New PKK Member Form */}
        <form
          onSubmit={handleAddMember}
          className="lg:col-span-5 lg:border-l lg:border-slate-100 lg:pl-6 space-y-3"
        >
          <datalist id="pkk-sie-options-list">
            {sieSuggestions.map((s) => (
              <option key={s.label} value={s.label} />
            ))}
          </datalist>

          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <UserPlus className="w-4 h-4 text-emerald-800" aria-hidden="true" />
            <span>Tambah Pengurus / Anggota PKK</span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Kelompok PKK
            </label>
            <select
              value={newGroup}
              onChange={(e) => setNewGroup(e.target.value as CanonicalPkkCategory)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              {PKK_GROUP_META.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              {selectedGroupMeta.description}
            </p>
          </div>

          {newGroup === 'sie' && (
            <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2">
              <label
                htmlFor="pkk-new-sie-name"
                className="block text-xs font-semibold text-emerald-950"
              >
                Nama Sie. (Isi Sendiri) *
              </label>
              <input
                id="pkk-new-sie-name"
                type="text"
                required
                list="pkk-sie-options-list"
                value={newSieName}
                onChange={(e) => setNewSieName(e.target.value)}
                placeholder="Ketik bebas, misal: Sie. Kesehatan / Sie. Konsumsi"
                className="w-full px-3 py-2 text-sm bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
              <div className="space-y-1">
                <div className="text-[11px] text-emerald-900/80">
                  Pilih cepat atau ketik nama Sie. baru di atas:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sieSuggestions.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => setNewSieName(item.label)}
                      className={`px-2 py-0.5 text-[11px] rounded border transition-colors ${
                        newSieName.trim().toLowerCase() === item.label.toLowerCase()
                          ? 'bg-emerald-800 text-white border-emerald-800'
                          : item.isExisting
                            ? 'bg-teal-100 text-teal-950 border-teal-300 hover:bg-teal-200'
                            : 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Lengkap *
            </label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Contoh: Ibu Siti Aminah"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Jabatan *
            </label>
            <input
              type="text"
              required
              value={newPosition}
              onChange={(e) => setNewPosition(e.target.value)}
              placeholder={`Contoh: ${selectedGroupMeta.quickPositions[0]}`}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {selectedGroupMeta.quickPositions.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNewPosition(preset)}
                  className="px-2 py-0.5 text-[11px] text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Keterangan / Blok / Tugas (Opsional)
            </label>
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Contoh: Dasawisma Anggrek / Blok A-04"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Foto Profil (Opsional)
            </label>
            <div className="flex items-center gap-3">
              {newPhoto ? (
                <img
                  src={newPhoto}
                  alt="Pratinjau foto baru"
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-[11px] font-semibold text-teal-800 shrink-0">
                  Inisial
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {uploadingTarget === 'new' ? 'Memproses...' : 'Upload Foto'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingTarget === 'new'}
                    onChange={(e) => handlePhotoUpload(e, 'new')}
                    className="sr-only"
                  />
                </label>
                {newPhoto && (
                  <button
                    type="button"
                    onClick={() => setNewPhoto('')}
                    className="text-xs text-slate-500 hover:text-red-700"
                  >
                    Pakai Inisial
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              Untuk anggota Sie./Dasawisma jumlah banyak, kosongkan foto agar halaman ringan dimuat.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting || uploadingTarget === 'new'}
            className="w-full py-2.5 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors"
          >
            {submitting ? 'Menyimpan...' : 'Simpan Pengurus PKK'}
          </button>
        </form>
      </div>
    </div>
  );
}
