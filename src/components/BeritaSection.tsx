import { Check, Copy, ImageDown, MessageCircle, Newspaper, Plus, Share2, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { authFetch } from '../lib/auth';
import { formatDateId, getDivisionShortLabel } from '../lib/format';
import { compressImageFile } from '../lib/imageUpload';
import {
  buildCleanShareUrl,
  createNewsShareCardFile,
  getSharePreviewNotice,
  triggerDownloadFile,
} from '../lib/shareCard';
import type { DivisionId, DivisionInfo, NewsItem, UserRole } from '../types';

const DEFAULT_NEWS_CATEGORIES = [
  'Pengumuman',
  'Lingkungan',
  'Keamanan',
  'Kesehatan',
  'Sosial',
];

interface BeritaSectionProps {
  news: NewsItem[];
  divisions?: DivisionInfo[];
  role: UserRole;
  compact?: boolean;
  regionCode?: string;
  locationName?: string;
  selectedNewsId?: string | null;
  onSelectNewsId?: (newsId: string | null) => void;
  onViewAll?: () => void;
}

export function BeritaSection({
  news,
  divisions = [],
  role,
  compact = false,
  regionCode = 'RT 01 / RW 05',
  locationName = 'Balai Warga Kelurahan Dinoyo',
  selectedNewsId,
  onSelectNewsId,
  onViewAll,
}: BeritaSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [readingNews, setReadingNews] = useState<NewsItem | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Share feedback states
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [sharingNative, setSharingNative] = useState(false);

  // Create news modal states
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Pengumuman');
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [divisionId, setDivisionId] = useState<DivisionId>('');
  const [customDivisions, setCustomDivisions] = useState<string[]>([]);
  const [addingDivision, setAddingDivision] = useState(false);
  const [newDivisionInput, setNewDivisionInput] = useState('');
  const [author, setAuthor] = useState('Pengurus RT 01 / RW 05');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedNewsId) return;
    const match = news.find((n) => n.id === selectedNewsId);
    if (match) {
      setReadingNews(match);
    }
  }, [selectedNewsId, news]);

  useEffect(() => {
    setCopiedLink(false);
    setShareNote(null);
  }, [readingNews?.id]);

  const categories = useMemo(() => {
    const set = new Set<string>(news.map((n) => n.category).filter(Boolean));
    return Array.from(set);
  }, [news]);

  const availableCategories = useMemo(() => {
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
    news.forEach((n) => pushCategory(n.category));
    customCategories.forEach(pushCategory);
    pushCategory(category);
    return list;
  }, [news, customCategories, category]);

  const availableDivisions = useMemo(() => {
    const map = new Map<string, string>();
    divisions.forEach((d) => map.set(d.id, d.shortName));
    const pushCustom = (raw: string | undefined) => {
      const trimmed = (raw || '').trim();
      if (!trimmed || trimmed === 'umum' || map.has(trimmed)) return;
      map.set(trimmed, getDivisionShortLabel(trimmed, divisions));
    };
    news.forEach((n) => pushCustom(n.divisionId));
    customDivisions.forEach(pushCustom);
    pushCustom(divisionId);
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [divisions, news, customDivisions, divisionId]);

  const visibleNews = useMemo(() => {
    const filtered =
      selectedCategory === 'all'
        ? news
        : news.filter((n) => n.category === selectedCategory);
    return compact ? filtered.slice(0, 3) : filtered;
  }, [news, selectedCategory, compact]);

  const openReader = (item: NewsItem) => {
    setReadingNews(item);
    onSelectNewsId?.(item.id);
  };

  const closeReader = () => {
    setReadingNews(null);
    onSelectNewsId?.(null);
  };

  const applyCustomCategory = (rawValue: string): string | null => {
    const cleaned = rawValue.trim().slice(0, 40);
    if (!cleaned) return null;
    setCustomCategories((prev) =>
      prev.some((c) => c.toLowerCase() === cleaned.toLowerCase()) ? prev : [...prev, cleaned]
    );
    setCategory(cleaned);
    setNewCategoryInput('');
    setAddingCategory(false);
    return cleaned;
  };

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

  const handleNewsFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError(null);
    setUploadingImage(true);
    try {
      const { dataUrl } = await compressImageFile(file, 'hero');
      setImageUrl(dataUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memproses foto berita.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCreateNews = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const resolvedCategory =
        (addingCategory && applyCustomCategory(newCategoryInput)) || category;
      const resolvedDivision =
        (addingDivision && applyCustomDivision(newDivisionInput)) || divisionId;
      const res = await authFetch('/api/news', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          category: resolvedCategory,
          divisionId: resolvedDivision,
          author,
          imageUrl,
          summary,
          content,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menerbitkan berita');
      setShowCreateModal(false);
      setTitle('');
      setCategory('Pengumuman');
      setAddingCategory(false);
      setNewCategoryInput('');
      setDivisionId('');
      setAddingDivision(false);
      setNewDivisionInput('');
      setImageUrl('');
      setSummary('');
      setContent('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteNews = async (newsId: string) => {
    try {
      const res = await authFetch(`/api/news/${newsId}`, { method: 'DELETE' });
      if (!res.ok) return;
      setConfirmDeleteId(null);
      if (readingNews?.id === newsId) {
        closeReader();
      }
    } catch {
      // ignore
    }
  };

  const buildShareUrl = (item: NewsItem) => buildCleanShareUrl('berita', item.id);

  const buildNewsWhatsAppText = (item: NewsItem) => {
    const shareUrl = buildShareUrl(item);
    const snippet = (item.summary || item.content || '').replace(/\s+/g, ' ').trim().slice(0, 180);
    const divLabel =
      item.divisionId && item.divisionId !== 'umum'
        ? ` · ${getDivisionShortLabel(item.divisionId, divisions)}`
        : '';
    return [
      `*${item.title}*`,
      `${item.category}${divLabel} · ${formatDateId(item.publishedAt.slice(0, 10))} (${regionCode})`,
      snippet ? `\n${snippet}` : '',
      `\nBaca selengkapnya: ${shareUrl}`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopyShareLink = async (item: NewsItem) => {
    const shareUrl = buildShareUrl(item);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setShareNote(getSharePreviewNotice('berita'));
      window.setTimeout(() => setCopiedLink(false), 3000);
    } catch {
      setShareNote(`Salin tautan berikut: ${shareUrl}`);
    }
  };

  const handleDownloadShareCard = async (item: NewsItem) => {
    setSharingNative(true);
    try {
      const cardFile = await createNewsShareCardFile(item, regionCode);
      if (cardFile) {
        triggerDownloadFile(cardFile);
        setShareNote('Kartu pratinjau berita (JPG) diunduh. Lampirkan ke WhatsApp agar pratinjau langsung tampak.');
      }
    } finally {
      setSharingNative(false);
    }
  };

  const handleNativeShare = async (item: NewsItem) => {
    const shareUrl = buildShareUrl(item);
    const shareText = buildNewsWhatsAppText(item);
    setShareNote(null);

    if (typeof navigator.share !== 'function') {
      await handleCopyShareLink(item);
      return;
    }

    setSharingNative(true);
    try {
      const cardFile = await createNewsShareCardFile(item, regionCode);

      const fileSharePayload: ShareData | null = cardFile
        ? {
            title: item.title,
            text: shareText,
            files: [cardFile],
          }
        : null;

      if (fileSharePayload && navigator.canShare?.(fileSharePayload)) {
        try {
          await navigator.share(fileSharePayload);
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            return;
          }
          // Retry with URL share if OS target rejects file sharing
        }
      }

      await navigator.share({
        title: item.title,
        text: shareText,
        url: shareUrl,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      await handleCopyShareLink(item);
    } finally {
      setSharingNative(false);
    }
  };

  return (
    <div className={compact ? 'space-y-5' : 'space-y-8'}>
      {!compact && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Berita {regionCode}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Kabar lingkungan, laporan kegiatan, dan pengumuman resmi warga {locationName}.
            </p>
          </div>

          {role === 'pengurus' && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Buat Berita</span>
            </button>
          )}
        </div>
      )}

      {!compact && (
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 w-fit">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              selectedCategory === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Semua Berita
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {compact && (
        <div className="flex items-center justify-between gap-4 pb-2 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900">
              Berita {regionCode}
            </h2>
            <p className="text-xs text-slate-500">
              Kabar lingkungan & pengumuman resmi pengurus
            </p>
          </div>
          {onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap shrink-0"
            >
              Semua Berita →
            </button>
          )}
        </div>
      )}

      {visibleNews.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <p className="text-sm font-medium text-slate-800">
            Belum ada berita yang diterbitkan.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {visibleNews.map((item) => (
            <article
              key={item.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between transition-colors hover:border-slate-300"
            >
              <div>
                <div className="aspect-[16/9] bg-slate-100 overflow-hidden">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-emerald-50 via-slate-50 to-slate-100 p-4 text-center">
                      <Newspaper className="w-6 h-6 text-emerald-700 mb-1" aria-hidden="true" />
                      <span className="text-[11px] font-medium text-slate-600">
                        {item.category}
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                    <span className="font-semibold text-emerald-800">
                      {item.category}
                    </span>
                    {item.divisionId && item.divisionId !== 'umum' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700">
                          {getDivisionShortLabel(item.divisionId, divisions)}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatDateId(item.publishedAt.slice(0, 10))}</span>
                  </div>

                  <h3 className="mt-1.5 font-display text-sm sm:text-base font-bold text-slate-900 leading-snug line-clamp-2">
                    {item.title}
                  </h3>

                  <p className="mt-1.5 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                    {item.summary}
                  </p>
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 truncate">
                  {item.author}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {!compact && role === 'pengurus' && (
                    confirmDeleteId === item.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteNews(item.id)}
                          className="px-2 py-0.5 text-[11px] font-semibold text-white bg-red-600 rounded"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 rounded"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        aria-label={`Hapus berita ${item.title}`}
                        className="p-1 text-slate-400 hover:text-red-700 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => openReader(item)}
                    className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap"
                  >
                    Baca →
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Article Reader Modal */}
      {readingNews && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="news-reader-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          onClick={closeReader}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl max-w-xl w-full overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {readingNews.imageUrl && (
              <div className="aspect-[16/9] bg-slate-100 overflow-hidden shrink-0">
                <img
                  src={readingNews.imageUrl}
                  alt={readingNews.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="p-6 overflow-y-auto space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="text-xs text-slate-500">
                  <span className="font-semibold text-emerald-800">
                    {readingNews.category}
                  </span>
                  {readingNews.divisionId && readingNews.divisionId !== 'umum'
                    ? ` · ${getDivisionShortLabel(readingNews.divisionId, divisions)}`
                    : ''}{' '}
                  · {formatDateId(readingNews.publishedAt.slice(0, 10))}
                </div>
                <button
                  type="button"
                  onClick={closeReader}
                  aria-label="Tutup berita"
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <h3
                id="news-reader-title"
                className="font-display text-xl font-bold text-slate-900 leading-snug"
              >
                {readingNews.title}
              </h3>

              <div className="text-xs text-slate-500 pb-3 border-b border-slate-100">
                Ditulis oleh <span className="font-medium text-slate-800">{readingNews.author}</span>
              </div>

              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {readingNews.content}
              </p>

              {/* Share Options */}
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Bagikan Berita
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={sharingNative}
                      onClick={() => handleNativeShare(readingNews)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{sharingNative ? 'Menyiapkan...' : 'Bagikan'}</span>
                    </button>

                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(buildNewsWhatsAppText(readingNews))}`}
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
                      onClick={() => handleDownloadShareCard(readingNews)}
                      title="Unduh kartu pratinjau JPG untuk dikirim ke WhatsApp"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <ImageDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Kartu</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyShareLink(readingNews)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {copiedLink ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedLink ? 'Tersalin' : 'Salin Link'}</span>
                    </button>
                  </div>
                </div>
                {shareNote && (
                  <p className="text-[11px] text-emerald-800">{shareNote}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create News Modal (shortcut for Pengurus) */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-news-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3
                id="create-news-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                Terbitkan Berita Baru
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Tutup form berita"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateNews} className="mt-4 space-y-4">
              {formError && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Judul Berita
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Pemeliharaan Lampu Jalan Blok A–C Selesai"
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
                        setAddingCategory((prev) => !prev);
                        setNewCategoryInput('');
                      }}
                      className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap"
                    >
                      {addingCategory ? 'Batal' : '+ Tambah Kategori'}
                    </button>
                  </div>
                  <select
                    value={addingCategory ? '__custom__' : category}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setAddingCategory(true);
                      } else {
                        setAddingCategory(false);
                        setCategory(e.target.value);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  >
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="__custom__">+ Tulis Kategori Baru...</option>
                  </select>
                  {addingCategory && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={40}
                        value={newCategoryInput}
                        onChange={(e) => setNewCategoryInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            applyCustomCategory(newCategoryInput);
                          }
                        }}
                        placeholder="Contoh: Kegiatan PKK / Lomba"
                        className="min-w-0 flex-1 px-2.5 py-1.5 text-xs border border-emerald-300 rounded-lg bg-emerald-50/40 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                      <button
                        type="button"
                        onClick={() => applyCustomCategory(newCategoryInput)}
                        disabled={!newCategoryInput.trim()}
                        className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0"
                      >
                        Pakai
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Foto Berita (Opsional)
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer transition-colors whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {uploadingImage
                          ? 'Memproses...'
                          : imageUrl
                            ? 'Ganti Foto'
                            : 'Upload Foto'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploadingImage}
                        onChange={handleNewsFileUpload}
                        className="sr-only"
                      />
                    </label>
                    {imageUrl && (
                      <button
                        type="button"
                        onClick={() => setImageUrl('')}
                        className="px-2.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg whitespace-nowrap shrink-0"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {imageUrl && (
                <img
                  src={imageUrl}
                  alt="Pratinjau foto berita"
                  referrerPolicy="no-referrer"
                  className="w-full h-32 object-cover rounded-lg border border-slate-200"
                />
              )}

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
                        setDivisionId(e.target.value);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  >
                    <option value="">Umum / Pengurus RT</option>
                    {availableDivisions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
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
                        placeholder="Contoh: PKK / Karang Taruna"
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
                    Penulis / Pengirim
                  </label>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ringkasan Singkat (Opsional)
                </label>
                <input
                  type="text"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Ringkasan satu kalimat untuk kartu berita..."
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
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Tulis informasi lengkap untuk warga RT 01 / RW 05..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  {submitting ? 'Menerbitkan...' : 'Terbitkan Berita'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
