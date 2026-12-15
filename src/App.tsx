import { useCallback, useEffect, useState } from 'react';
import { AgendaSection } from './components/AgendaSection';
import { BeritaSection } from './components/BeritaSection';
import { KasDivisiSection } from './components/KasDivisiSection';
import { LiveToastStack } from './components/LiveToastStack';
import { MobileBottomNav } from './components/MobileBottomNav';
import { NotificationDrawer } from './components/NotificationDrawer';
import { NotulenRapatSection } from './components/NotulenRapatSection';
import { OverviewSection } from './components/OverviewSection';
import { PengurusLoginPage } from './components/PengurusLoginPage';
import { PengurusPortalPage } from './components/PengurusPortalPage';
import { ProposalFormModal } from './components/ProposalFormModal';
import { SocialLinksBar } from './components/SocialLinksBar';
import { StrukturPengurusSection } from './components/StrukturPengurusSection';
import { type NavTab, TopBar } from './components/TopBar';
import { ActiveAlertBanner, UrgentAlertModal } from './components/UrgentAlertOverlay';
import { UsulanWargaSection } from './components/UsulanWargaSection';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';
import { useRtRealtime } from './hooks/useRtRealtime';
import { fetchCurrentUser, logoutSession, authFetch } from './lib/auth';
import { userHasPermission } from './lib/permissions';
import { syncExistingWebPushSubscription } from './lib/fcm';
import type { AuthUser, NotificationItem } from './types';

type PortalRoute = 'warga' | 'pengurus' | 'superadmin';

function resolveRouteFromLocation(): PortalRoute {
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/superadmin')) return 'superadmin';
  if (path.startsWith('/pengurus')) return 'pengurus';
  return 'warga';
}

export default function App() {
  const {
    state,
    loading,
    error,
    connectionState,
    toasts,
    dismissToast,
    watchedProposalIds,
    toggleWatchProposal,
    markNotificationRead,
    markAllNotificationsRead,
    acknowledgedAlertIds,
    acknowledgeAlert,
    refreshState,
  } = useRtRealtime();

  const [portalRoute, setPortalRoute] = useState<PortalRoute>(resolveRouteFromLocation);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [activeTab, setActiveTab] = useState<NavTab>('ringkasan');
  const [proposalFormOpen, setProposalFormOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);
  const [selectedNewsId, setSelectedNewsId] = useState<string | null>(null);
  const [selectedNotulenId, setSelectedNotulenId] = useState<string | null>(null);
  const [selectedAgendaId, setSelectedAgendaId] = useState<string | null>(null);
  const [manualAlertId, setManualAlertId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((user) => {
        if (active) {
          setAuthUser(user);
          setAuthChecking(false);
        }
      })
      .catch(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setPortalRoute(resolveRouteFromLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const applyDeepLink = (pathname: string, searchString: string) => {
      const params = new URLSearchParams(searchString);
      const tabParam = params.get('tab');
      const proposalParam = params.get('proposalId');
      let beritaParam = params.get('berita');
      let notulenParam = params.get('notulen');
      let agendaParam = params.get('agenda');
      const alertParam = params.get('alertId');

      const beritaPath = /^\/berita\/([^/?#]+)$/i.exec(pathname);
      const notulenPath = /^\/notulen\/([^/?#]+)$/i.exec(pathname);
      const agendaPath = /^\/agenda\/([^/?#]+)$/i.exec(pathname);
      if (!beritaParam && beritaPath) beritaParam = decodeURIComponent(beritaPath[1]);
      if (!notulenParam && notulenPath) notulenParam = decodeURIComponent(notulenPath[1]);
      if (!agendaParam && agendaPath) agendaParam = decodeURIComponent(agendaPath[1]);

      const validTabs: NavTab[] = [
        'ringkasan',
        'berita',
        'kas',
        'notulen',
        'usulan',
        'agenda',
        'struktur',
      ];
      if (/^\/struktur\/?$/i.test(pathname)) {
        setPortalRoute('warga');
        setActiveTab('struktur');
      }
      if (tabParam && validTabs.includes(tabParam as NavTab)) {
        setPortalRoute('warga');
        setActiveTab(tabParam as NavTab);
      }
      if (beritaParam) {
        setPortalRoute('warga');
        setActiveTab('berita');
        setSelectedNewsId(beritaParam);
      }
      if (notulenParam) {
        setPortalRoute('warga');
        setActiveTab('notulen');
        setSelectedNotulenId(notulenParam);
      }
      if (agendaParam) {
        setPortalRoute('warga');
        setActiveTab('agenda');
        setSelectedAgendaId(agendaParam);
      }
      if (proposalParam) {
        setPortalRoute('warga');
        setActiveTab('usulan');
        setSelectedProposalId(proposalParam);
      }
      if (alertParam) {
        setPortalRoute('warga');
        setManualAlertId(alertParam);
      }
    };

    if (
      window.location.search ||
      /^\/(?:berita|notulen|agenda)\/[^/]+/i.test(window.location.pathname) ||
      /^\/struktur\/?$/i.test(window.location.pathname)
    ) {
      const initialPath = window.location.pathname || '/';
      const initialParams = new URLSearchParams(window.location.search);
      const initialBerita =
        initialParams.get('berita') ||
        (/^\/berita\/([^/?#]+)$/i.exec(initialPath)?.[1]
          ? decodeURIComponent(/^\/berita\/([^/?#]+)$/i.exec(initialPath)![1])
          : null);
      const initialNotulen =
        initialParams.get('notulen') ||
        (/^\/notulen\/([^/?#]+)$/i.exec(initialPath)?.[1]
          ? decodeURIComponent(/^\/notulen\/([^/?#]+)$/i.exec(initialPath)![1])
          : null);
      const initialAgenda =
        initialParams.get('agenda') ||
        (/^\/agenda\/([^/?#]+)$/i.exec(initialPath)?.[1]
          ? decodeURIComponent(/^\/agenda\/([^/?#]+)$/i.exec(initialPath)![1])
          : null);
      applyDeepLink(initialPath, window.location.search);
      const nextUrl = initialBerita
        ? `/berita/${encodeURIComponent(initialBerita)}`
        : initialNotulen
          ? `/notulen/${encodeURIComponent(initialNotulen)}`
          : initialAgenda
            ? `/agenda/${encodeURIComponent(initialAgenda)}`
            : /^\/struktur\/?$/i.test(initialPath) || initialParams.get('tab') === 'struktur'
              ? '/struktur'
              : '/';
      window.history.replaceState({}, '', nextUrl);
    }

    const handleSwMessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; url?: string } | undefined;
      if (msg?.type === 'PORTAL_NAVIGATE' && msg.url) {
        try {
          const parsed = new URL(msg.url, window.location.origin);
          if (parsed.search || /^\/(?:berita|notulen|agenda)\/[^/]+/i.test(parsed.pathname)) {
            applyDeepLink(parsed.pathname, parsed.search);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        } catch {
          // Ignore malformed navigation messages
        }
      }
    };

    navigator.serviceWorker?.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker?.removeEventListener('message', handleSwMessage);
    };
  }, []);

  useEffect(() => {
    let cleanup = () => {};
    syncExistingWebPushSubscription(() => {
      refreshState();
    })
      .then((unsub) => {
        cleanup = unsub;
      })
      .catch(() => undefined);
    return () => {
      cleanup();
    };
  }, [refreshState]);

  useEffect(() => {
    const fullTitle = `${state.siteSettings.webTitle} · ${state.siteSettings.regionIdentity}`;
    document.title = fullTitle;
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) {
      ogTitle.setAttribute('content', fullTitle);
    }
  }, [state.siteSettings]);

  const syncQueryParam = useCallback((key: 'berita' | 'notulen' | 'agenda', value: string | null) => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname === '/pengurus' || window.location.pathname === '/superadmin') {
      return;
    }
    const nextUrl = value ? `/${key}/${encodeURIComponent(value)}` : '/';
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  const syncNewsQueryParam = useCallback(
    (newsId: string | null) => {
      setSelectedNewsId(newsId);
      syncQueryParam('berita', newsId);
    },
    [syncQueryParam]
  );

  const syncNotulenQueryParam = useCallback(
    (notulenId: string | null) => {
      setSelectedNotulenId(notulenId);
      syncQueryParam('notulen', notulenId);
    },
    [syncQueryParam]
  );

  const syncAgendaQueryParam = useCallback(
    (agendaId: string | null) => {
      setSelectedAgendaId(agendaId);
      syncQueryParam('agenda', agendaId);
    },
    [syncQueryParam]
  );

  const navigateWargaTab = useCallback(
    (tab: NavTab) => {
      setNotificationsOpen(false);
      if (tab !== 'berita') setSelectedNewsId(null);
      if (tab !== 'notulen') setSelectedNotulenId(null);
      if (tab !== 'agenda') setSelectedAgendaId(null);
      if (typeof window !== 'undefined') {
        const nextUrl = tab === 'struktur' ? '/struktur' : '/';
        if (
          window.location.pathname !== '/pengurus' &&
          window.location.pathname !== '/superadmin' &&
          `${window.location.pathname}${window.location.search}` !== nextUrl
        ) {
          window.history.replaceState({}, '', nextUrl);
        }
      }
      setActiveTab(tab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const navigatePortal = useCallback((target: PortalRoute) => {
    const targetPath =
      target === 'superadmin'
        ? '/superadmin'
        : target === 'pengurus'
          ? '/pengurus'
          : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setPortalRoute(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const unreadCount = state.notifications.filter((n) => !n.read).length;
  const activeAlerts = (state.alerts || []).filter((a) => a.active);
  const modalAlert =
    (manualAlertId ? state.alerts.find((a) => a.id === manualAlertId) : null) ||
    activeAlerts.find((a) => !acknowledgedAlertIds.has(a.id)) ||
    null;

  const handleOpenNotification = useCallback(
    (notification: NotificationItem) => {
      navigatePortal('warga');
      setNotificationsOpen(false);
      if (notification.type === 'agenda_new') {
        setActiveTab('agenda');
        setSelectedProposalId(null);
      } else if (notification.type === 'treasury_new') {
        setActiveTab('kas');
        setSelectedProposalId(null);
      } else {
        setActiveTab('usulan');
        if (notification.proposalId) {
          setSelectedProposalId(notification.proposalId);
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [navigatePortal]
  );

  const handleProposalSubmitted = (createdId: string) => {
    setProposalFormOpen(false);
    if (!watchedProposalIds.includes(createdId)) {
      toggleWatchProposal(createdId);
    }
    setActiveTab('usulan');
    setSelectedProposalId(createdId);
  };

  const handleLogout = async () => {
    await logoutSession();
    setAuthUser(null);
    navigatePortal('pengurus');
  };

  const handleDeleteNotification = useCallback(async (id: string) => {
    const res = await authFetch(`/api/notifications/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'Gagal menghapus notifikasi.');
    }
  }, []);

  const handleClearNotifications = useCallback(async () => {
    const res = await authFetch('/api/notifications', { method: 'DELETE' });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'Gagal menghapus semua notifikasi.');
    }
  }, []);

  // Dedicated Separated Portal: Laman Pengurus & Superadmin (/pengurus or /superadmin)
  if (portalRoute === 'pengurus' || portalRoute === 'superadmin') {
    return (
      <>
        {authChecking ? (
          <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
            <div className="bg-white border border-slate-200 rounded-xl px-6 py-5 text-sm text-slate-600">
              Memeriksa sesi akun pengurus...
            </div>
          </div>
        ) : !authUser ? (
          <PengurusLoginPage
            webTitle={state.siteSettings.webTitle}
            regionIdentity={state.siteSettings.regionIdentity}
            onLoginSuccess={(user) => {
              setAuthUser(user);
              navigatePortal(user.role === 'superadmin' ? 'superadmin' : 'pengurus');
            }}
            onBackToWarga={() => navigatePortal('warga')}
          />
        ) : (
          <PengurusPortalPage
            authUser={authUser}
            state={state}
            connectionState={connectionState}
            unreadCount={unreadCount}
            initialTool={
              portalRoute === 'superadmin' && authUser.role === 'superadmin'
                ? 'akun_pengurus'
                : 'input_kas'
            }
            onOpenNotifications={() => setNotificationsOpen((prev) => !prev)}
            onBackToWarga={() => {
              setNotificationsOpen(false);
              navigatePortal('warga');
            }}
            onLogout={handleLogout}
          />
        )}

        <NotificationDrawer
          open={notificationsOpen}
          onClose={() => setNotificationsOpen(false)}
          notifications={state.notifications}
          watchedProposalIds={watchedProposalIds}
          connectionState={connectionState}
          onMarkRead={markNotificationRead}
          onMarkAllRead={markAllNotificationsRead}
          onOpenNotification={handleOpenNotification}
          canManage={Boolean(authUser)}
          onDeleteNotification={handleDeleteNotification}
          onClearNotifications={handleClearNotifications}
          topOffsetClass="top-16"
        />

        <LiveToastStack
          toasts={toasts}
          onDismiss={dismissToast}
          onOpenNotification={handleOpenNotification}
        />
      </>
    );
  }

  // Public Citizen Portal: Laman Warga (/)
  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] text-slate-900">
      <TopBar
        webTitle={state.siteSettings.webTitle}
        activeTab={activeTab}
        onSelectTab={navigateWargaTab}
        onOpenProposalForm={() => {
          setNotificationsOpen(false);
          setProposalFormOpen(true);
        }}
      />

      <WorkspaceToolbar
        regionIdentity={state.siteSettings.regionIdentity}
        hotlineNumber={state.siteSettings.hotlineNumber}
        hotlineLabel={state.siteSettings.hotlineLabel}
        instagramUrl={state.siteSettings.instagramUrl}
        tiktokUrl={state.siteSettings.tiktokUrl}
        youtubeUrl={state.siteSettings.youtubeUrl}
        authUser={authUser}
        onOpenPengurusPortal={() => {
          setNotificationsOpen(false);
          navigatePortal(authUser?.role === 'superadmin' ? 'superadmin' : 'pengurus');
        }}
        unreadCount={unreadCount}
        onOpenNotifications={() => setNotificationsOpen((prev) => !prev)}
        connectionState={connectionState}
      />

      <ActiveAlertBanner
        activeAlerts={activeAlerts}
        onOpenAlert={(id) => setManualAlertId(id)}
      />

      <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {loading ? (
          <div className="space-y-6" aria-busy="true" aria-label="Memuat data portal RT">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-7 h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="lg:col-span-5 h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
            <div className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          </div>
        ) : error ? (
          <div className="bg-white border border-red-200 rounded-xl p-8 text-center max-w-lg mx-auto">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Gagal Memuat Data Portal RT
            </h2>
            <p className="mt-2 text-sm text-slate-600">{error}</p>
            <button
              type="button"
              onClick={refreshState}
              className="mt-4 px-4 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg"
            >
              Muat Ulang Data
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'ringkasan' && (
              <OverviewSection
                state={state}
                role="warga"
                watchedProposalIds={watchedProposalIds}
                onNavigate={navigateWargaTab}
                onOpenBerita={() => {
                  syncNewsQueryParam(null);
                  setActiveTab('berita');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onSelectNews={(newsId) => {
                  navigatePortal('warga');
                  syncNewsQueryParam(newsId);
                  setActiveTab('berita');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onSelectNotulen={(notulenId) => {
                  navigatePortal('warga');
                  syncNotulenQueryParam(notulenId);
                  setActiveTab('notulen');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onSelectProposal={(proposalId) => {
                  navigatePortal('warga');
                  setActiveTab('usulan');
                  setSelectedProposalId(proposalId);
                }}
                onOpenProposalForm={() => setProposalFormOpen(true)}
              />
            )}

            {activeTab === 'berita' && (
              <BeritaSection
                news={state.news}
                divisions={state.divisions}
                role="warga"
                regionCode={state.siteSettings.regionCode}
                locationName={state.siteSettings.locationName}
                selectedNewsId={selectedNewsId}
                onSelectNewsId={syncNewsQueryParam}
              />
            )}

            {activeTab === 'kas' && (
              <KasDivisiSection
                divisions={state.divisions}
                treasury={state.treasury}
                divisionReports={state.divisionReports || []}
                role={
                  authUser && userHasPermission(authUser, 'input_kas')
                    ? 'pengurus'
                    : 'warga'
                }
              />
            )}

            {activeTab === 'notulen' && (
              <NotulenRapatSection
                divisions={state.divisions}
                notulen={state.notulen}
                regionCode={state.siteSettings.regionCode}
                selectedNotulenId={selectedNotulenId}
                onSelectNotulenId={syncNotulenQueryParam}
              />
            )}

            {activeTab === 'usulan' && (
              <UsulanWargaSection
                proposals={state.proposals}
                divisions={state.divisions}
                role="warga"
                regionCode={state.siteSettings.regionCode}
                watchedProposalIds={watchedProposalIds}
                onToggleWatch={toggleWatchProposal}
                onOpenProposalForm={() => setProposalFormOpen(true)}
                selectedProposalId={selectedProposalId}
                onSelectProposalId={setSelectedProposalId}
              />
            )}

            {activeTab === 'agenda' && (
              <AgendaSection
                agenda={state.agenda}
                divisions={state.divisions}
                role="warga"
                regionCode={state.siteSettings.regionCode}
                selectedAgendaId={selectedAgendaId}
                onClearSelectedAgenda={() => syncAgendaQueryParam(null)}
              />
            )}

            {activeTab === 'struktur' && (
              <StrukturPengurusSection
                regionCode={state.siteSettings.regionCode}
                officials={state.officials}
                pkkMembers={state.pkkMembers || []}
                onBackHome={() => navigateWargaTab('ringkasan')}
              />
            )}
          </>
        )}
      </main>

      <footer className="bg-white border-t border-slate-200 mt-12 pb-24 md:pb-0">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/500309821_1300971965363211_2221899409798109426_n__1__55125c15.png"
              alt={`Logo ${state.siteSettings.webTitle}`}
              className="h-7 w-auto object-contain shrink-0"
            />
            <div>
              <span className="font-semibold text-slate-800">
                {state.siteSettings.webTitle} · {state.siteSettings.regionIdentity}
              </span>{' '}
              · {state.siteSettings.locationName}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <SocialLinksBar siteSettings={state.siteSettings} size="sm" />
            <div className="inline-flex items-center gap-2 text-[11px] text-slate-400 shrink-0">
              <span>© {new Date().getFullYear()}</span>
              <span aria-hidden="true">·</span>
              <span>Rights by</span>
              <img
                src="/assets/aistudio/Tejiwemo_black_e3801211.png"
                alt="Tejiwemo"
                className="h-3.5 w-auto object-contain opacity-85"
              />
            </div>
          </div>
        </div>
      </footer>

      <MobileBottomNav
        regionCode={state.siteSettings.regionCode}
        activeTab={activeTab}
        onSelectTab={navigateWargaTab}
        onOpenProposalForm={() => {
          setNotificationsOpen(false);
          setProposalFormOpen(true);
        }}
        onOpenNotifications={() => setNotificationsOpen((prev) => !prev)}
        notificationsOpen={notificationsOpen}
        unreadCount={unreadCount}
        authUser={authUser}
        onOpenPengurusPortal={() => {
          setNotificationsOpen(false);
          navigatePortal(authUser?.role === 'superadmin' ? 'superadmin' : 'pengurus');
        }}
      />

      <ProposalFormModal
        open={proposalFormOpen}
        divisions={state.divisions}
        regionCode={state.siteSettings.regionCode}
        onClose={() => setProposalFormOpen(false)}
        onSuccess={handleProposalSubmitted}
      />

      <NotificationDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        notifications={state.notifications}
        watchedProposalIds={watchedProposalIds}
        connectionState={connectionState}
        onMarkRead={markNotificationRead}
        onMarkAllRead={markAllNotificationsRead}
        onOpenNotification={handleOpenNotification}
        canManage={Boolean(authUser)}
        onDeleteNotification={handleDeleteNotification}
        onClearNotifications={handleClearNotifications}
      />

      <LiveToastStack
        toasts={toasts}
        onDismiss={dismissToast}
        onOpenNotification={handleOpenNotification}
      />

      <UrgentAlertModal
        alert={modalAlert}
        activeCount={activeAlerts.length}
        regionIdentity={state.siteSettings.regionIdentity}
        hotlineNumber={state.siteSettings.hotlineNumber}
        hotlineLabel={state.siteSettings.hotlineLabel}
        onAcknowledge={(id) => {
          acknowledgeAlert(id);
          if (manualAlertId === id) {
            setManualAlertId(null);
          }
        }}
      />
    </div>
  );
}
