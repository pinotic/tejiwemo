import type { SiteSettings } from '../types';

export function InstagramIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TikTokIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15.2a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.87a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1.01-.3Z" />
    </svg>
  );
}

export function YouTubeIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M23.14 7.06a2.96 2.96 0 0 0-2.08-2.09C19.22 4.48 12 4.48 12 4.48s-7.22 0-9.06.49A2.96 2.96 0 0 0 .86 7.06C.37 8.9.37 12.75.37 12.75s0 3.85.49 5.69a2.96 2.96 0 0 0 2.08 2.09c1.84.49 9.06.49 9.06.49s7.22 0 9.06-.49a2.96 2.96 0 0 0 2.08-2.09c.49-1.84.49-5.69.49-5.69s0-3.85-.49-5.69ZM9.65 16.22V9.28l6.1 3.47-6.1 3.47Z" />
    </svg>
  );
}

interface SocialLinksBarProps {
  siteSettings: Pick<SiteSettings, 'instagramUrl' | 'tiktokUrl' | 'youtubeUrl'>;
  size?: 'sm' | 'md';
  className?: string;
}

export function normalizeSafeSocialHref(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

export function SocialLinksBar({
  siteSettings,
  size = 'md',
  className = '',
}: SocialLinksBarProps) {
  const items = [
    {
      id: 'instagram',
      label: 'Instagram',
      href: normalizeSafeSocialHref(siteSettings.instagramUrl),
      icon: InstagramIcon,
      hoverClass: 'hover:text-pink-600 hover:border-pink-200 hover:bg-pink-50/70',
    },
    {
      id: 'tiktok',
      label: 'TikTok',
      href: normalizeSafeSocialHref(siteSettings.tiktokUrl),
      icon: TikTokIcon,
      hoverClass: 'hover:text-slate-950 hover:border-slate-300 hover:bg-slate-100',
    },
    {
      id: 'youtube',
      label: 'YouTube',
      href: normalizeSafeSocialHref(siteSettings.youtubeUrl),
      icon: YouTubeIcon,
      hoverClass: 'hover:text-red-600 hover:border-red-200 hover:bg-red-50/70',
    },
  ].filter((item): item is typeof item & { href: string } => Boolean(item.href));

  if (items.length === 0) return null;

  const btnClass = size === 'sm' ? 'p-1.5 rounded-lg' : 'p-2 rounded-lg';
  const iconClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <div
      className={`inline-flex items-center gap-1.5 ${className}`.trim()}
      aria-label="Media sosial"
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <a
            key={item.id}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={item.label}
            title={item.label}
            className={`${btnClass} inline-flex items-center justify-center text-slate-600 bg-slate-50 border border-slate-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${item.hoverClass}`}
          >
            <Icon className={iconClass} />
          </a>
        );
      })}
    </div>
  );
}
