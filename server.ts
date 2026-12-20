import 'dotenv/config';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ActivityItem,
  AgendaAttendee,
  AgendaItem,
  AuthRole,
  AuthUser,
  CashEntryLine,
  DivisionCashReport,
  DivisionId,
  DivisionInfo,
  HeroConfig,
  LetterCode,
  LetterFormData,
  LetterRecord,
  LetterSettings,
  LettersWorkspacePayload,
  MeetingNoteItem,
  NewsItem,
  NotificationItem,
  OfficialsSortMode,
  OverlayPlacement,
  PengurusPermission,
  PkkGroup,
  PkkMember,
  ProposalItem,
  ProposalStatus,
  ProposalUrgency,
  RtOfficial,
  RtRealtimeEvent,
  RtSnapshotState,
  SiteSettings,
  TreasuryTransaction,
  UrgentAlertCategory,
  UrgentAlertItem,
} from './src/types.ts';
import {
  ALL_PENGURUS_PERMISSIONS,
  normalizePermissions,
  userHasPermission,
} from './src/lib/permissions.ts';
import {
  createDefaultLetterSettings,
  deriveApplicantSummary,
  derivePrimaryNik,
  extractDateParts,
  formatLetterNumber,
  getEffectiveTextBlocks,
  validateLetterForm,
} from './src/lib/letterTemplates.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'rt-state.json');
const AUTH_FILE = path.join(DATA_DIR, 'rt-auth.json');
const LETTERS_FILE = path.join(DATA_DIR, 'rt-letters.json');
const FCM_TOKENS_FILE = path.join(DATA_DIR, 'rt-fcm-tokens.json');

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);

function stripSurroundingQuotes(val: string | undefined): string {
  return (val || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

function isPlaceholderEnv(val: string): boolean {
  const lower = val.toLowerCase();
  return (
    !lower ||
    lower.includes('your-project-id') ||
    lower.includes('your-supabase-') ||
    lower.includes('your-firebase-') ||
    lower.includes('your-web-push-') ||
    lower.includes('123456789012') ||
    lower.includes('abcdef123456') ||
    lower === 'supabase_url' ||
    lower === 'supabase_service_role_key'
  );
}

const RAW_SUPABASE_URL = stripSurroundingQuotes(
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
);
const SUPABASE_SERVICE_ROLE_KEY = stripSurroundingQuotes(
  process.env.SUPABASE_SERVICE_ROLE_KEY
);
const USE_SUPABASE = Boolean(
  RAW_SUPABASE_URL &&
    SUPABASE_SERVICE_ROLE_KEY &&
    !isPlaceholderEnv(RAW_SUPABASE_URL) &&
    !isPlaceholderEnv(SUPABASE_SERVICE_ROLE_KEY)
);

let SUPABASE_URL = USE_SUPABASE ? RAW_SUPABASE_URL : '';
let supabaseInitError: string | null = null;
let supabaseAdmin: SupabaseClient | null = null;
let supabaseFallbackToLocal = false;

function isSupabaseActive(): boolean {
  return (
    USE_SUPABASE &&
    !supabaseInitError &&
    Boolean(supabaseAdmin) &&
    !supabaseFallbackToLocal
  );
}

if (USE_SUPABASE) {
  try {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(RAW_SUPABASE_URL);
    } catch {
      throw new Error(
        `SUPABASE_URL tidak valid ("${RAW_SUPABASE_URL.slice(0, 40)}"). Harus berupa URL valid seperti https://<project-id>.supabase.co`
      );
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new Error(
        `SUPABASE_URL harus diawali https:// (ditemukan "${parsedUrl.protocol}")`
      );
    }
    if (
      parsedUrl.hostname === 'supabase.com' ||
      parsedUrl.hostname.endsWith('.supabase.com') ||
      parsedUrl.pathname.includes('/dashboard')
    ) {
      throw new Error(
        'SUPABASE_URL berisi URL dashboard Supabase, bukan Project API URL (contoh benar: https://<project-id>.supabase.co).'
      );
    }
    // Use clean origin for standard *.supabase.co URLs to avoid accidental trailing paths
    SUPABASE_URL = parsedUrl.hostname.endsWith('.supabase.co')
      ? parsedUrl.origin
      : RAW_SUPABASE_URL.replace(/\/+$/, '');

    if (
      SUPABASE_SERVICE_ROLE_KEY === 'SUPABASE_SERVICE_ROLE_KEY' ||
      SUPABASE_SERVICE_ROLE_KEY.length < 20
    ) {
      throw new Error(
        'SUPABASE_SERVICE_ROLE_KEY masih berisi placeholder atau terlalu pendek. Salin nilai asli dari Supabase Project Settings -> API Keys.'
      );
    }
    if (SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_publishable_')) {
      throw new Error(
        'SUPABASE_SERVICE_ROLE_KEY memakai Publishable/Anon key (sb_publishable_...), bukan Secret / service_role key.'
      );
    }
    supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch (err) {
    supabaseInitError =
      err instanceof Error ? err.message : 'Gagal inisialisasi klien Supabase admin.';
    if (IS_SERVERLESS) {
      console.error('Supabase init error:', supabaseInitError);
    } else {
      console.warn(
        `Supabase tidak aktif di mode lokal (${supabaseInitError}). Menggunakan penyimpanan lokal data/rt-state.json.`
      );
      supabaseFallbackToLocal = true;
    }
  }
}

// --- Firebase Cloud Messaging (FCM) Initialization & Helpers ---
let fcmInitError: string | null = null;
let fcmMessaging: Messaging | null = null;

function parseFirebaseServiceAccount(): {
  projectId: string;
  clientEmail: string;
  privateKey: string;
} | null {
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    const decoded = rawJson.startsWith('{')
      ? rawJson
      : Buffer.from(rawJson, 'base64').toString('utf-8');
    const parsed = JSON.parse(decoded) as {
      project_id?: string;
      projectId?: string;
      client_email?: string;
      clientEmail?: string;
      private_key?: string;
      privateKey?: string;
    };
    const projectId = (parsed.project_id || parsed.projectId || '').trim();
    const clientEmail = (parsed.client_email || parsed.clientEmail || '').trim();
    const privateKey = (parsed.private_key || parsed.privateKey || '').replace(/\\n/g, '\n').trim();
    if (projectId && clientEmail && privateKey) {
      return { projectId, clientEmail, privateKey };
    }
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON tidak memiliki project_id, client_email, atau private_key.');
  }

  const projectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();

  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }
  return null;
}

try {
  const sa = parseFirebaseServiceAccount();
  if (sa) {
    const existingApp = getApps().find((a) => a.name === 'portal-warga-admin');
    const adminApp =
      existingApp ||
      initializeApp(
        {
          credential: cert(sa),
        },
        'portal-warga-admin'
      );
    fcmMessaging = getMessaging(adminApp);
  }
} catch (err) {
  fcmInitError = err instanceof Error ? err.message : 'Gagal inisialisasi Firebase Admin SDK.';
  console.error('Firebase Admin init error:', fcmInitError);
}

function getFcmWebConfig() {
  const apiKey = (process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || '').trim();
  const authDomain = (
    process.env.VITE_FIREBASE_AUTH_DOMAIN ||
    process.env.FIREBASE_AUTH_DOMAIN ||
    ''
  ).trim();
  const projectId = (
    process.env.VITE_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  const storageBucket = (
    process.env.VITE_FIREBASE_STORAGE_BUCKET ||
    process.env.FIREBASE_STORAGE_BUCKET ||
    ''
  ).trim();
  const messagingSenderId = (
    process.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    process.env.FIREBASE_MESSAGING_SENDER_ID ||
    ''
  ).trim();
  const appId = (process.env.VITE_FIREBASE_APP_ID || process.env.FIREBASE_APP_ID || '').trim();
  const vapidKey = (
    process.env.VITE_FIREBASE_VAPID_KEY ||
    process.env.FIREBASE_VAPID_KEY ||
    ''
  ).trim();

  const webPushReady = Boolean(
    apiKey &&
      projectId &&
      messagingSenderId &&
      appId &&
      vapidKey &&
      !isPlaceholderEnv(apiKey) &&
      !isPlaceholderEnv(projectId) &&
      !isPlaceholderEnv(messagingSenderId) &&
      !isPlaceholderEnv(appId) &&
      !isPlaceholderEnv(vapidKey)
  );
  return {
    webPushReady,
    serverPushReady: Boolean(fcmMessaging),
    firebaseConfig: webPushReady
      ? {
          apiKey,
          authDomain: authDomain || `${projectId}.firebaseapp.com`,
          projectId,
          storageBucket: storageBucket || `${projectId}.firebasestorage.app`,
          messagingSenderId,
          appId,
        }
      : null,
    vapidKey: webPushReady ? vapidKey : null,
  };
}

interface StoredFcmToken {
  token: string;
  platform: 'web' | 'android' | 'ios';
  userAgent?: string;
  updatedAt: string;
}

function loadLocalFcmTokens(): StoredFcmToken[] {
  try {
    if (!fs.existsSync(FCM_TOKENS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(FCM_TOKENS_FILE, 'utf-8'));
    return Array.isArray(parsed) ? (parsed as StoredFcmToken[]) : [];
  } catch {
    return [];
  }
}

function saveLocalFcmTokens(items: StoredFcmToken[]): void {
  if (isSupabaseActive() || IS_SERVERLESS) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(FCM_TOKENS_FILE, JSON.stringify(items, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist rt-fcm-tokens.json:', err);
  }
}

async function upsertFcmToken(
  token: string,
  platform: 'web' | 'android' | 'ios',
  userAgent?: string
): Promise<void> {
  const now = new Date().toISOString();
  if (isSupabaseActive() && supabaseAdmin) {
    const { error } = await supabaseAdmin.from('fcm_tokens').upsert(
      {
        token,
        platform,
        user_agent: userAgent ? userAgent.slice(0, 240) : null,
        updated_at: now,
      },
      { onConflict: 'token' }
    );
    if (error) {
      throw new Error(`Supabase fcm_tokens upsert error: ${error.message}`);
    }
    return;
  }

  const existing = loadLocalFcmTokens().filter((t) => t.token !== token);
  existing.unshift({ token, platform, userAgent: userAgent?.slice(0, 240), updatedAt: now });
  saveLocalFcmTokens(existing.slice(0, 500));
}

async function deleteFcmTokens(tokens: string[]): Promise<void> {
  if (tokens.length === 0) return;
  if (isSupabaseActive() && supabaseAdmin) {
    await supabaseAdmin.from('fcm_tokens').delete().in('token', tokens);
    return;
  }
  const removeSet = new Set(tokens);
  const remaining = loadLocalFcmTokens().filter((t) => !removeSet.has(t.token));
  saveLocalFcmTokens(remaining);
}

async function listFcmTokens(): Promise<string[]> {
  if (isSupabaseActive() && supabaseAdmin) {
    const { data, error } = await supabaseAdmin.from('fcm_tokens').select('token');
    if (error) {
      console.error('Supabase fcm_tokens select error:', error.message);
      return [];
    }
    return (data || [])
      .map((row: { token?: string }) => row.token)
      .filter((t): t is string => Boolean(t));
  }
  return loadLocalFcmTokens().map((t) => t.token);
}

let lastFcmDiagnostic: {
  at: string;
  successCount: number;
  failureCount: number;
  error: string | null;
} | null = null;

function resolveNotificationTargetUrl(notification: NotificationItem): string {
  switch (notification.type) {
    case 'agenda_new':
      return '/?tab=agenda';
    case 'treasury_new':
      return '/?tab=kas';
    case 'proposal_new':
    case 'proposal_status':
      return notification.proposalId
        ? `/?tab=usulan&proposalId=${encodeURIComponent(notification.proposalId)}`
        : '/?tab=usulan';
  }
}

function resolvePublicHttpsOrigin(req?: express.Request): string | null {
  if (req) {
    const protoHeader = (req.headers['x-forwarded-proto'] || req.protocol || '')
      .toString()
      .split(',')[0]
      .trim();
    const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '')
      .toString()
      .split(',')[0]
      .trim();
    if (protoHeader === 'https' && hostHeader) {
      return `https://${hostHeader}`;
    }
  }
  const prodUrl = (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '').trim();
  if (prodUrl) {
    return prodUrl.startsWith('http') ? prodUrl.replace(/^http:\/\//i, 'https://') : `https://${prodUrl}`;
  }
  return null;
}

async function sendFcmPushForNotification(
  notification: NotificationItem,
  req?: express.Request
): Promise<void> {
  if (!fcmMessaging) {
    lastFcmDiagnostic = {
      at: new Date().toISOString(),
      successCount: 0,
      failureCount: 0,
      error: fcmInitError || 'Firebase Admin SDK belum terkonfigurasi di server.',
    };
    return;
  }
  if (!ALLOWED_NOTIFICATION_TYPES.has(notification.type)) return;

  const tokens = await listFcmTokens();
  if (tokens.length === 0) {
    lastFcmDiagnostic = {
      at: new Date().toISOString(),
      successCount: 0,
      failureCount: 0,
      error: 'Belum ada token perangkat terdaftar di tabel fcm_tokens.',
    };
    return;
  }

  const targetPath = resolveNotificationTargetUrl(notification);
  const httpsOrigin = resolvePublicHttpsOrigin(req);
  const iconPath = '/assets/aistudio/500309821_1300971965363211_2221899409798109426_n__1__55125c15.png';
  const iconUrl = httpsOrigin ? `${httpsOrigin}${iconPath}` : iconPath;
  const staleTokens: string[] = [];
  let totalSuccess = 0;
  let totalFailure = 0;
  let firstError: string | null = null;

  for (let i = 0; i < tokens.length; i += 500) {
    const chunk = tokens.slice(i, i + 500);
    const batchResult = await fcmMessaging.sendEachForMulticast({
      tokens: chunk,
      notification: {
        title: notification.title,
        body: notification.message,
      },
      data: {
        type: notification.type,
        notificationId: notification.id,
        proposalId: notification.proposalId || '',
        url: targetPath,
      },
      webpush: {
        headers: {
          Urgency: 'high',
        },
        ...(httpsOrigin
          ? {
              fcmOptions: {
                link: `${httpsOrigin}${targetPath}`,
              },
            }
          : {}),
        notification: {
          title: notification.title,
          body: notification.message,
          icon: iconUrl,
          badge: iconUrl,
          tag: notification.id,
        },
      },
      android: {
        priority: 'high',
        notification: {
          channelId: 'portal_warga_default',
        },
      },
    });

    totalSuccess += batchResult.successCount;
    totalFailure += batchResult.failureCount;

    batchResult.responses.forEach((resp, idx) => {
      if (!resp.success && resp.error) {
        const code = resp.error.code;
        if (!firstError) {
          firstError = `${code}: ${resp.error.message}`;
        }
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          staleTokens.push(chunk[idx]);
        }
      }
    });
  }

  lastFcmDiagnostic = {
    at: new Date().toISOString(),
    successCount: totalSuccess,
    failureCount: totalFailure,
    error: firstError,
  };

  if (staleTokens.length > 0) {
    await deleteFcmTokens(staleTokens).catch(() => undefined);
  }
}

function buildAlertPushCopy(alert: UrgentAlertItem): { title: string; body: string } {
  let prefix = '[PERINGATAN DARURAT]';
  if (alert.category === 'kebakaran') {
    prefix = '[SIAGA KEBAKARAN]';
  } else if (alert.category === 'banjir') {
    prefix = '[SIAGA BANJIR]';
  } else if (alert.category === 'gempa') {
    prefix = '[PERINGATAN GEMPA]';
  } else if (alert.category === 'kejahatan') {
    prefix = '[WASPADA KEJAHATAN]';
  } else if (alert.category === 'bencana') {
    prefix = '[PERINGATAN BENCANA]';
  } else if (alert.category === 'kematian') {
    prefix = '[BERITA DUKA]';
  }

  const pushTitle = `${prefix} ${alert.title}`.slice(0, 110);
  const parts: string[] = [];
  if (alert.category === 'kematian' && alert.deceasedName) {
    parts.push(`Telah berpulang: ${alert.deceasedName}`);
  }
  if (alert.location) {
    parts.push(`Lokasi: ${alert.location}`);
  }
  parts.push(alert.message);
  return {
    title: pushTitle,
    body: parts.join(' · ').slice(0, 220),
  };
}

async function sendFcmPushForAlert(
  alert: UrgentAlertItem,
  req?: express.Request
): Promise<void> {
  if (!fcmMessaging) {
    lastFcmDiagnostic = {
      at: new Date().toISOString(),
      successCount: 0,
      failureCount: 0,
      error: fcmInitError || 'Firebase Admin SDK belum terkonfigurasi di server.',
    };
    return;
  }

  const tokens = await listFcmTokens();
  if (tokens.length === 0) {
    lastFcmDiagnostic = {
      at: new Date().toISOString(),
      successCount: 0,
      failureCount: 0,
      error: 'Belum ada token perangkat terdaftar di tabel fcm_tokens.',
    };
    return;
  }

  const targetPath = `/?alertId=${encodeURIComponent(alert.id)}`;
  const httpsOrigin = resolvePublicHttpsOrigin(req);
  const iconPath = '/assets/aistudio/500309821_1300971965363211_2221899409798109426_n__1__55125c15.png';
  const iconUrl = httpsOrigin ? `${httpsOrigin}${iconPath}` : iconPath;
  const { title, body } = buildAlertPushCopy(alert);
  const staleTokens: string[] = [];
  let totalSuccess = 0;
  let totalFailure = 0;
  let firstError: string | null = null;

  for (let i = 0; i < tokens.length; i += 500) {
    const chunk = tokens.slice(i, i + 500);
    const batchResult = await fcmMessaging.sendEachForMulticast({
      tokens: chunk,
      notification: {
        title,
        body,
      },
      data: {
        type: 'urgent_alert',
        alertId: alert.id,
        category: alert.category,
        url: targetPath,
        forceDisplay: '1',
        title,
        body,
      },
      webpush: {
        headers: {
          Urgency: 'high',
        },
        ...(httpsOrigin
          ? {
              fcmOptions: {
                link: `${httpsOrigin}${targetPath}`,
              },
            }
          : {}),
        notification: {
          title,
          body,
          icon: iconUrl,
          badge: iconUrl,
          tag: alert.id,
          requireInteraction: true,
          renotify: true,
        },
      },
      android: {
        priority: 'high',
        notification: {
          channelId: 'portal_warga_urgent',
        },
      },
    });

    totalSuccess += batchResult.successCount;
    totalFailure += batchResult.failureCount;

    batchResult.responses.forEach((resp, idx) => {
      if (!resp.success && resp.error) {
        const code = resp.error.code;
        if (!firstError) {
          firstError = `${code}: ${resp.error.message}`;
        }
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          staleTokens.push(chunk[idx]);
        }
      }
    });
  }

  lastFcmDiagnostic = {
    at: new Date().toISOString(),
    successCount: totalSuccess,
    failureCount: totalFailure,
    error: firstError,
  };

  if (staleTokens.length > 0) {
    await deleteFcmTokens(staleTokens).catch(() => undefined);
  }
}

let dirtyState = false;
let dirtyAuth = false;
let dirtyLetters = false;
let lettersTableMissing = false;

const VALID_STATUSES: ProposalStatus[] = [
  'Diajukan',
  'Ditinjau',
  'Disetujui',
  'Dikerjakan',
  'Selesai',
  'Ditolak',
];

function isValidDivision(divisionId: string | undefined): divisionId is DivisionId {
  return Boolean(divisionId && state.divisions.some((d) => d.id === divisionId));
}

function sanitizeImageInput(raw: string | undefined, maxDataLen = 450_000): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= maxDataLen ? trimmed : undefined;
  }
  if (/^(https?:\/\/|\/)/i.test(trimmed)) {
    return trimmed.slice(0, 500);
  }
  return undefined;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveRequestOrigin(req: express.Request): string {
  const host =
    (req.headers['x-forwarded-host'] as string | undefined)
      ?.split(',')[0]
      ?.trim() ||
    req.get('host') ||
    'localhost:3000';
  const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)
    ?.split(',')[0]
    ?.trim()
    ?.toLowerCase();
  const proto = isLocalHost ? protoHeader || req.protocol || 'http' : 'https';
  return `${proto}://${host}`;
}

function resolvePublicAssetPath(rawPath: string): string | null {
  const normalizedRel = rawPath.replace(/^\/+/, '').replace(/\\/g, '/');
  if (!normalizedRel || normalizedRel.includes('..')) return null;

  const candidateRoots = [
    path.resolve(__dirname, 'dist'),
    path.resolve(__dirname, 'public'),
    path.resolve(__dirname),
  ];

  for (const root of candidateRoots) {
    const resolved = path.resolve(root, normalizedRel);
    if (!resolved.startsWith(root + path.sep) && resolved !== root) continue;
    // Only serve files under assets/ or src/assets/ to prevent exposing arbitrary files
    const relFromBase = path.relative(root, resolved).replace(/\\/g, '/');
    if (
      !relFromBase.startsWith('assets/') &&
      !relFromBase.startsWith('src/assets/')
    ) {
      continue;
    }
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      return resolved;
    }
  }
  return null;
}

function inferImageMimeType(rawUrl: string | undefined): string {
  if (!rawUrl) return 'image/jpeg';
  const trimmed = rawUrl.trim().toLowerCase();
  if (trimmed.startsWith('data:image/png') || /\.png(\?|$)/.test(trimmed)) return 'image/png';
  if (trimmed.startsWith('data:image/webp') || /\.webp(\?|$)/.test(trimmed)) return 'image/webp';
  if (trimmed.startsWith('data:image/gif') || /\.gif(\?|$)/.test(trimmed)) return 'image/gif';
  return 'image/jpeg';
}

function inferImageExtension(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'image/gif') return 'gif';
  return 'jpg';
}

function readImageDimensionsFromBuffer(
  buf: Buffer
): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  // PNG signature: 89 50 4E 47
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }
  // JPEG signature: FF D8
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 8 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buf[offset + 1];
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      if (offset + 4 >= buf.length) break;
      const segLen = buf.readUInt16BE(offset + 2);
      if (segLen < 2) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 9 <= buf.length) {
        return {
          height: buf.readUInt16BE(offset + 5),
          width: buf.readUInt16BE(offset + 7),
        };
      }
      offset += 2 + segLen;
    }
  }
  // GIF signature
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
    return {
      width: buf.readUInt16LE(6),
      height: buf.readUInt16LE(8),
    };
  }
  return null;
}

function resolveLocalNewsImageDimensions(
  rawImg: string | undefined,
  fallbackPath: string | null
): { width: number; height: number } | null {
  try {
    const trimmed = (rawImg || '').trim();
    const dataMatch =
      /^data:(image\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i.exec(
        trimmed
      );
    if (dataMatch) {
      const buf = Buffer.from(dataMatch[2].replace(/\s+/g, ''), 'base64');
      return readImageDimensionsFromBuffer(buf);
    }
    if (trimmed.startsWith('/')) {
      const localPath = resolvePublicAssetPath(trimmed);
      if (localPath) {
        const fd = fs.openSync(localPath, 'r');
        try {
          const sample = Buffer.alloc(65536);
          const bytesRead = fs.readSync(fd, sample, 0, sample.length, 0);
          return readImageDimensionsFromBuffer(sample.subarray(0, bytesRead));
        } finally {
          fs.closeSync(fd);
        }
      }
    }
    if (!trimmed && fallbackPath) {
      const sample = fs.readFileSync(fallbackPath);
      return readImageDimensionsFromBuffer(sample);
    }
  } catch {
    // ignore dimension probe errors
  }
  return null;
}

function resolveShareTargetFromRequest(req: express.Request): {
  beritaId: string;
  notulenId: string;
  agendaId: string;
} {
  let beritaId =
    typeof req.query?.berita === 'string' ? req.query.berita.trim() : '';
  let notulenId =
    typeof req.query?.notulen === 'string' ? req.query.notulen.trim() : '';
  let agendaId =
    typeof req.query?.agenda === 'string' ? req.query.agenda.trim() : '';

  const rawPath = (req.originalUrl || req.url || req.path || '').split('?')[0];
  const beritaPathMatch = /^\/berita\/([^/?#]+)$/i.exec(rawPath);
  const notulenPathMatch = /^\/notulen\/([^/?#]+)$/i.exec(rawPath);
  const agendaPathMatch = /^\/agenda\/([^/?#]+)$/i.exec(rawPath);

  if (!beritaId && beritaPathMatch) {
    beritaId = decodeURIComponent(beritaPathMatch[1]);
  }
  if (!notulenId && notulenPathMatch) {
    notulenId = decodeURIComponent(notulenPathMatch[1]);
  }
  if (!agendaId && agendaPathMatch) {
    agendaId = decodeURIComponent(agendaPathMatch[1]);
  }

  return { beritaId, notulenId, agendaId };
}

function injectNewsOpenGraphHtml(rawHtml: string, req: express.Request): string {
  const origin = resolveRequestOrigin(req);
  const { beritaId, notulenId, agendaId } = resolveShareTargetFromRequest(req);

  const newsItem = beritaId
    ? state.news.find((n) => n.id === beritaId)
    : undefined;
  const notulenItem =
    !newsItem && notulenId
      ? state.notulen.find((n) => n.id === notulenId)
      : undefined;
  const agendaItem =
    !newsItem && !notulenItem && agendaId
      ? state.agenda.find((a) => a.id === agendaId)
      : undefined;

  const compactFallbackPath = resolvePublicAssetPath('/assets/og-fallback.jpg');
  const hasCompactFallback = Boolean(compactFallbackPath);
  const fallbackLogoUrl = hasCompactFallback
    ? `${origin}/assets/og-fallback.jpg`
    : `${origin}/assets/aistudio/500309821_1300971965363211_2221899409798109426_n__1__55125c15.png`;

  let title = `${state.siteSettings.webTitle} · ${state.siteSettings.regionIdentity}`;
  let description = `Portal Warga ${state.siteSettings.regionIdentity}: berita warga, kas setiap divisi, form & progress usulan warga, agenda, dan notifikasi real-time.`;
  let ogType: 'article' | 'website' = 'website';
  let pageUrl = `${origin}/`;
  let imageAlt = state.siteSettings.webTitle;

  if (newsItem) {
    title = `${newsItem.title} — ${state.siteSettings.webTitle} ${state.siteSettings.regionCode}`;
    description = (newsItem.summary || newsItem.content || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
    ogType = 'article';
    pageUrl = `${origin}/berita/${encodeURIComponent(newsItem.id)}`;
    imageAlt = newsItem.title;
  } else if (notulenItem) {
    title = `Notulen Rapat: ${notulenItem.title} — ${state.siteSettings.webTitle} ${state.siteSettings.regionCode}`;
    const hostInfo = notulenItem.host || notulenItem.location;
    const rawNotulenDesc = `${notulenItem.date} · ${hostInfo} — ${notulenItem.decisions || notulenItem.agendaTopics}`;
    description = rawNotulenDesc.replace(/\s+/g, ' ').trim().slice(0, 180);
    ogType = 'article';
    pageUrl = `${origin}/notulen/${encodeURIComponent(notulenItem.id)}`;
    imageAlt = notulenItem.title;
  } else if (agendaItem) {
    title = `Agenda: ${agendaItem.title} — ${state.siteSettings.webTitle} ${state.siteSettings.regionCode}`;
    const rawAgendaDesc = `${agendaItem.date} (${agendaItem.startTime}–${agendaItem.endTime} WIB) · ${agendaItem.location}${agendaItem.description ? ` — ${agendaItem.description}` : ''}`;
    description = rawAgendaDesc.replace(/\s+/g, ' ').trim().slice(0, 180);
    ogType = 'article';
    pageUrl = `${origin}/agenda/${encodeURIComponent(agendaItem.id)}`;
    imageAlt = agendaItem.title;
  }

  const imgVersion = newsItem
    ? crypto
        .createHash('md5')
        .update(`${newsItem.publishedAt}:${newsItem.imageUrl || ''}`)
        .digest('hex')
        .slice(0, 8)
    : '';
  const imageType = newsItem
    ? newsItem.imageUrl
      ? inferImageMimeType(newsItem.imageUrl)
      : hasCompactFallback
        ? 'image/jpeg'
        : 'image/png'
    : hasCompactFallback
      ? 'image/jpeg'
      : 'image/png';
  const imageExt = inferImageExtension(imageType);
  const imageUrl = newsItem
    ? `${origin}/api/news/${encodeURIComponent(newsItem.id)}/og-${imgVersion}.${imageExt}`
    : fallbackLogoUrl;
  const dims = newsItem
    ? resolveLocalNewsImageDimensions(newsItem.imageUrl, compactFallbackPath)
    : hasCompactFallback
      ? { width: 1200, height: 630 }
      : null;

  const safeTitle = escapeHtmlAttr(title);
  const safeDesc = escapeHtmlAttr(description);
  const safeImage = escapeHtmlAttr(imageUrl);
  const safeImageType = escapeHtmlAttr(imageType);
  const safeImageAlt = escapeHtmlAttr(imageAlt);
  const safeSiteName = escapeHtmlAttr(`${state.siteSettings.webTitle} · ${state.siteSettings.regionCode}`);
  const safeUrl = escapeHtmlAttr(pageUrl);

  let html = rawHtml;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${safeTitle}</title>`);
  html = html.replace(
    /<meta\s+name="description"[\s\S]*?\/>/i,
    () => `<meta name="description" content="${safeDesc}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    () => `<meta property="og:title" content="${safeTitle}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    () => `<meta property="og:description" content="${safeDesc}" />`
  );
  html = html.replace(
    /<meta\s+property="og:type"[\s\S]*?\/>/i,
    () => `<meta property="og:type" content="${ogType}" />`
  );
  html = html.replace(/\s*<meta\s+property="og:(?:url|site_name|image[^"]*)"[\s\S]*?\/>/gi, '');
  html = html.replace(/\s*<meta\s+name="twitter:(?:title|description|image[^"]*)"[\s\S]*?\/>/gi, '');

  const extraMetaLines = [
    `<meta property="og:site_name" content="${safeSiteName}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta property="og:image" content="${safeImage}" />`,
    `<meta property="og:image:secure_url" content="${safeImage}" />`,
    `<meta property="og:image:type" content="${safeImageType}" />`,
    ...(dims
      ? [
          `<meta property="og:image:width" content="${dims.width}" />`,
          `<meta property="og:image:height" content="${dims.height}" />`,
        ]
      : []),
    `<meta property="og:image:alt" content="${safeImageAlt}" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeImage}" />`,
  ];
  const extraMeta = extraMetaLines.join('\n    ');

  if (/<meta\s+name="twitter:card"[\s\S]*?\/>/i.test(html)) {
    html = html.replace(
      /(<meta\s+name="twitter:card"[\s\S]*?\/>)/i,
      (match) => `${match}\n    ${extraMeta}`
    );
  } else {
    html = html.replace(/<\/head>/i, () => `    ${extraMeta}\n  </head>`);
  }
  return html;
}

function getOfficialHierarchyRank(position: string): number {
  const pos = position.toLowerCase();
  if (/\bwakil\s+ketua\b/i.test(pos)) return 1;
  if (/\bketua\b/i.test(pos) && !/\bkoordinator\b/i.test(pos)) return 0;
  if (/\bsekretaris\b/i.test(pos)) return 2;
  if (/\bbendahara\b/i.test(pos)) return 3;
  return 4;
}

function sortOfficialsByHierarchy(list: RtOfficial[]): RtOfficial[] {
  return [...list]
    .map((item, idx) => ({ item, idx, rank: getOfficialHierarchyRank(item.position) }))
    .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx))
    .map((entry) => entry.item);
}

function createSeedState(): RtSnapshotState {
  const seed: RtSnapshotState = {
    siteSettings: {
      webTitle: 'Portal Warga',
      regionCode: 'RT 01 / RW 05',
      regionIdentity: 'RT 01 / RW 05 · Kelurahan Dinoyo',
      locationName: 'Balai Warga Kelurahan Dinoyo',
      hotlineNumber: '085536362553',
      hotlineLabel: 'Satgas Anti Bullying dan Kekerasan',
      instagramUrl: 'https://www.instagram.com/',
      tiktokUrl: 'https://www.tiktok.com/',
      youtubeUrl: 'https://www.youtube.com/',
    },
    hero: {
      eyebrow: 'RT 01 / RW 05 · Kelurahan Dinoyo',
      title: 'Portal Warga RT 01 Dinoyo',
      subtitle:
        'Info kegiatan, laporan kas divisi bulanan, dan pantau usulan secara real-time.',
      imageUrl: '/src/assets/images/hero_dinoyo_rt01_1794982207800.jpg',
      primaryCtaLabel: 'Ajukan Usulan',
      secondaryCtaLabel: 'Kas Divisi',
    },
    officialsSortMode: 'auto',
    officials: [
      {
        id: 'off-1',
        name: 'Bpk. H. Ahmad Fauzi',
        position: 'Ketua RT 01',
        roleGroup: 'inti',
        block: 'Blok A-01 · Dinoyo',
        schedule: 'Layanan Warga: Senin–Sabtu, 18:30–21:00 WIB',
        photoUrl: '/src/assets/images/pengurus_ketua_rt_1794982800746.jpg',
      },
      {
        id: 'off-2',
        name: 'Ibu Dewi Kartika',
        position: 'Sekretaris RT',
        roleGroup: 'inti',
        block: 'Blok B-05 · Dinoyo',
        schedule: 'Administrasi & Surat Pengantar',
        photoUrl: '/src/assets/images/pengurus_sekretaris_rt_1794982801152.jpg',
      },
      {
        id: 'off-3',
        name: 'Bpk. Bambang Sutrisno',
        position: 'Bendahara RT',
        roleGroup: 'inti',
        block: 'Blok A-11 · Dinoyo',
        schedule: 'Verifikasi Laporan Kas Bulanan',
        photoUrl: '/src/assets/images/pengurus_bendahara_rt_1794982800996.jpg',
      },
    ],
    pkkMembers: [
      {
        id: 'pkk-ketua-1',
        name: 'Nanik Wijaya',
        position: 'Ketua PKK',
        group: 'inti',
        note: 'TP PKK RT.01 / RW.05 Dinoyo',
      },
    ],
    divisions: [
      {
        id: 'kebersihan',
        name: 'Divisi Kebersihan & Lingkungan',
        shortName: 'Kebersihan',
        coordinator: 'Bpk. Hendra Wijaya',
        description:
          'Pengelolaan sampah rumah tangga, bank sampah, penghijauan jalur taman, dan saluran drainase lingkungan.',
        annualBudget: 18000000,
        photoUrl: '/src/assets/images/koordinator_kebersihan_1794982802849.jpg',
      },
      {
        id: 'keamanan',
        name: 'Divisi Keamanan & Ketertiban',
        shortName: 'Keamanan',
        coordinator: 'Bpk. Rahmat Hidayat',
        description:
          'Operasional satpam cluster, pemeliharaan CCTV portal utama, jadwal ronda warga, dan sistem akses gerbang.',
        annualBudget: 24000000,
        photoUrl: '/src/assets/images/koordinator_keamanan_1794982803960.jpg',
      },
      {
        id: 'sosial',
        name: 'Divisi Sosial, Kesehatan & PKK',
        shortName: 'Sosial & PKK',
        coordinator: 'Ibu Ratna Sari',
        description:
          'Layanan Posyandu balita & lansia, santunan duka/sakit warga, dan kegiatan pemberdayaan keluarga.',
        annualBudget: 14500000,
        photoUrl: '/src/assets/images/koordinator_sosial_1794982804581.jpg',
      },
      {
        id: 'pemuda',
        name: 'Divisi Pemuda & Olahraga',
        shortName: 'Pemuda',
        coordinator: 'Sdr. Dimas Pratama',
        description:
          'Pengelolaan lapangan serbaguna, senam pagi mingguan, karang taruna, dan peringatan hari besar nasional.',
        annualBudget: 12000000,
        photoUrl: '/src/assets/images/koordinator_pemuda_1794982803573.jpg',
      },
      {
        id: 'infrastruktur',
        name: 'Divisi Infrastruktur & Penerangan',
        shortName: 'Infrastruktur',
        coordinator: 'Bpk. Agus Santoso',
        description:
          'Pemeliharaan PJU (lampu jalan), pengaspalan jalan blok, perbaikan pos kamling, dan balai warga.',
        annualBudget: 22000000,
        photoUrl: '/src/assets/images/koordinator_infrastruktur_1794982804740.jpg',
      },
    ],
    activities: [],
    treasury: [
      {
        id: 'trx-101',
        divisionId: 'kebersihan',
        date: '2026-11-02',
        description: 'Alokasi Iuran Kebersihan Warga Bulan November (64 KK)',
        type: 'pemasukan',
        amount: 3200000,
        recordedBy: 'Bendahara RT',
        referenceCode: 'KAS-KBR-1101',
      },
      {
        id: 'trx-102',
        divisionId: 'kebersihan',
        date: '2026-11-06',
        description: 'Retribusi Pengangkutan Sampah & Armada Gerobak',
        type: 'pengeluaran',
        amount: 1450000,
        recordedBy: 'Bpk. Hendra Wijaya',
        referenceCode: 'KAS-KBR-1102',
      },
      {
        id: 'trx-103',
        divisionId: 'kebersihan',
        date: '2026-11-12',
        description: 'Pembelian 30 Bibit Tanaman & Kantong Sampah Biodegradable',
        type: 'pengeluaran',
        amount: 480000,
        recordedBy: 'Bpk. Hendra Wijaya',
        referenceCode: 'KAS-KBR-1103',
      },
      {
        id: 'trx-104',
        divisionId: 'keamanan',
        date: '2026-11-02',
        description: 'Alokasi Iuran Keamanan Lingkungan Bulan November',
        type: 'pemasukan',
        amount: 5120000,
        recordedBy: 'Bendahara RT',
        referenceCode: 'KAS-KMN-1101',
      },
      {
        id: 'trx-105',
        divisionId: 'keamanan',
        date: '2026-11-05',
        description: 'Honorarium 2 Petugas Keamanan Shift Malam & Pagi',
        type: 'pengeluaran',
        amount: 3400000,
        recordedBy: 'Bpk. Rahmat Hidayat',
        referenceCode: 'KAS-KMN-1102',
      },
      {
        id: 'trx-106',
        divisionId: 'keamanan',
        date: '2026-11-14',
        description: 'Pengadaan 2 Kamera CCTV Night-Vision Titik Blok D',
        type: 'pengeluaran',
        amount: 1150000,
        recordedBy: 'Bpk. Rahmat Hidayat',
        referenceCode: 'KAS-KMN-1103',
      },
      {
        id: 'trx-111',
        divisionId: 'infrastruktur',
        date: '2026-11-01',
        description: 'Alokasi Dana Pemeliharaan Infrastruktur November',
        type: 'pemasukan',
        amount: 4500000,
        recordedBy: 'Bendahara RT',
        referenceCode: 'KAS-INF-1101',
      },
      {
        id: 'trx-112',
        divisionId: 'infrastruktur',
        date: '2026-11-13',
        description: 'Pengadaan 6 Unit Lampu LED PJU 40W & Kabel Tiang Blok C',
        type: 'pengeluaran',
        amount: 1920000,
        recordedBy: 'Bpk. Agus Santoso',
        referenceCode: 'KAS-INF-1102',
      },
      {
        id: 'trx-091',
        divisionId: 'kebersihan',
        date: '2026-10-03',
        description: 'Iuran Kebersihan Warga Bulan Oktober (64 KK)',
        type: 'pemasukan',
        amount: 3200000,
        recordedBy: 'Bendahara RT',
        referenceCode: 'KAS-KBR-1001',
      },
      {
        id: 'trx-092',
        divisionId: 'kebersihan',
        date: '2026-10-18',
        description: 'Retribusi Pengangkutan Sampah Bulan Oktober',
        type: 'pengeluaran',
        amount: 1450000,
        recordedBy: 'Bpk. Hendra Wijaya',
        referenceCode: 'KAS-KBR-1002',
      },
      {
        id: 'trx-093',
        divisionId: 'keamanan',
        date: '2026-10-04',
        description: 'Iuran Keamanan Lingkungan Bulan Oktober',
        type: 'pemasukan',
        amount: 5120000,
        recordedBy: 'Bendahara RT',
        referenceCode: 'KAS-KMN-1001',
      },
      {
        id: 'trx-094',
        divisionId: 'keamanan',
        date: '2026-10-20',
        description: 'Honorarium Petugas Keamanan Bulan Oktober',
        type: 'pengeluaran',
        amount: 3400000,
        recordedBy: 'Bpk. Rahmat Hidayat',
        referenceCode: 'KAS-KMN-1002',
      },
      {
        id: 'trx-107',
        divisionId: 'sosial',
        date: '2026-10-05',
        description: 'Dana Sosial Warga & Subsidi Kelurahan untuk Posyandu Oktober',
        type: 'pemasukan',
        amount: 2450000,
        recordedBy: 'Ibu Ratna Sari',
        referenceCode: 'KAS-SOS-1001',
      },
      {
        id: 'trx-108',
        divisionId: 'sosial',
        date: '2026-10-19',
        description: 'Santunan Rawat Inap Warga Blok B-09 & Paket Buah',
        type: 'pengeluaran',
        amount: 600000,
        recordedBy: 'Ibu Ratna Sari',
        referenceCode: 'KAS-SOS-1002',
      },
      {
        id: 'trx-109',
        divisionId: 'pemuda',
        date: '2026-10-08',
        description: 'Donasi Turnamen Tenis Meja & Iuran Pemuda Oktober',
        type: 'pemasukan',
        amount: 1850000,
        recordedBy: 'Sdr. Dimas Pratama',
        referenceCode: 'KAS-PMD-1001',
      },
      {
        id: 'trx-110',
        divisionId: 'pemuda',
        date: '2026-10-22',
        description: 'Penggantian Net Lapangan Bulutangkis & Bola Voli',
        type: 'pengeluaran',
        amount: 425000,
        recordedBy: 'Sdr. Dimas Pratama',
        referenceCode: 'KAS-PMD-1002',
      },
      {
        id: 'trx-095',
        divisionId: 'infrastruktur',
        date: '2026-10-10',
        description: 'Perbaikan Engsel Pintu Gerbang Utama & Cat Trotoar',
        type: 'pengeluaran',
        amount: 850000,
        recordedBy: 'Bpk. Agus Santoso',
        referenceCode: 'KAS-INF-1001',
      },
    ],
    proposals: [],
    agenda: [],
    news: [
      {
        id: 'news-1',
        title: 'Pemasangan 2 Titik CCTV Tambahan di Simpang Blok D Rampung Diuji',
        category: 'Keamanan',
        summary:
          'Dua kamera pengawas night-vision kini aktif memantau akses masuk simpang Blok D selama 24 jam penuh.',
        content:
          'Pengurus Divisi Keamanan bersama tim teknis warga telah menyelesaikan pemasangan dan kalibrasi dua unit kamera CCTV beresolusi tinggi di simpang Blok D serta area parkir tamu. Rekaman terhubung langsung ke monitor Pos Kamling Utama untuk meningkatkan keamanan lingkungan terutama pada malam hari.',
        author: 'Bpk. Rahmat Hidayat · Div. Keamanan',
        publishedAt: '2026-11-16T09:00:00.000Z',
        imageUrl: '/src/assets/images/kegiatan_ronda_malam_1794973653012.jpg',
      },
      {
        id: 'news-2',
        title: 'Jadwal Angkut Sampah Terpilah & Kerja Bakti Menjelang Musim Hujan',
        category: 'Lingkungan',
        summary:
          'Pengangkutan sampah organik dilakukan setiap Selasa dan Jumat pagi; warga diimbau memilah dari rumah.',
        content:
          'Menjelang puncak musim hujan di wilayah Kelurahan Dinoyo, warga RT 01/RW 05 diimbau memastikan saluran air depan rumah bebas dari sampah plastik serta melakukan pemilahan sampah basah dan kering. Kerja bakti bersama akan dilaksanakan pada Minggu 22 November mulai pukul 07:00 WIB.',
        author: 'Bpk. Hendra Wijaya · Div. Kebersihan',
        publishedAt: '2026-11-14T14:30:00.000Z',
        imageUrl: '/src/assets/images/kegiatan_kerja_bakti_1794973651734.jpg',
      },
      {
        id: 'news-3',
        title: 'Layanan Cek Kesehatan Lansia & Balita Gratis di Balai Warga Dinoyo',
        category: 'Kesehatan',
        summary:
          'Kader PKK bersama Puskesmas membuka pemeriksaan tekanan darah, gula darah, dan vitamin balita pada 25 November.',
        content:
          'Divisi Sosial & PKK mengundang seluruh orang tua balita dan warga lansia RT 01/RW 05 untuk hadir dalam layanan Posyandu terpadu di Balai Warga. Tersedia pemeriksaan tekanan darah, cek gula darah gratis, penimbangan balita, serta paket makanan tambahan bergizi.',
        author: 'Ibu Ratna Sari · Div. Sosial & PKK',
        publishedAt: '2026-11-12T10:15:00.000Z',
        imageUrl: '/src/assets/images/kegiatan_posyandu_1794973652119.jpg',
      },
    ],
    notulen: [
      {
        id: 'not-1',
        referenceCode: 'NOT-2026-11-01',
        divisionId: 'Rapat Warga RT',
        host: 'Rumah Bpk. H. Ahmad Fauzi',
        title: 'Rapat Koordinasi Drainase & Penjadwalan Kerja Bakti November',
        date: '2026-11-14',
        time: '19:30 – 21:00 WIB',
        location: 'Blok A-01 (Rumah Bpk. H. Ahmad Fauzi)',
        leader: 'Bpk. Hendra Wijaya',
        noteTaker: 'Ibu Dewi Kartika',
        attendeesCount: 16,
        agendaTopics:
          'Evaluasi saluran air menjelang puncak musim hujan, kebutuhan karung sampah, dan pembagian regu kerja bakti Blok A–D.',
        decisions:
          '1. Kerja bakti pembersihan drainase ditetapkan Minggu pagi pukul 07:00 WIB.\n2. Pengadaan 2 unit tempat sampah terpilah ditempatkan di Taman Tengah.\n3. Jadwal angkut sampah organik tetap setiap Selasa & Jumat pagi.',
        createdAt: '2026-11-14T14:30:00.000Z',
      },
      {
        id: 'not-2',
        referenceCode: 'NOT-2026-11-02',
        divisionId: 'Pertemuan Bapak-Bapak',
        host: 'Rumah Bpk. Rahmat Hidayat',
        title: 'Evaluasi Titik Blind-Spot CCTV & Jadwal Patroli Malam',
        date: '2026-11-11',
        time: '20:00 – 21:30 WIB',
        location: 'Blok D-02 (Rumah Bpk. Rahmat Hidayat)',
        leader: 'Bpk. Rahmat Hidayat',
        noteTaker: 'Bpk. H. Ahmad Fauzi',
        attendeesCount: 12,
        agendaTopics:
          'Peninjauan rekaman CCTV simpang Blok D, penyesuaian jam tutup portal malam, dan koordinasi petugas jaga.',
        decisions:
          '1. Penambahan 2 kamera CCTV night-vision di simpang Blok D telah selesai diuji.\n2. Portal akses tamu ditutup mulai pukul 23:30 WIB dan wajib lapor di pos jaga.\n3. Patroli keliling blok dilakukan setiap 2 jam pada malam hari.',
        createdAt: '2026-11-11T15:00:00.000Z',
      },
      {
        id: 'not-3',
        referenceCode: 'NOT-2026-11-03',
        divisionId: 'Pertemuan Ibu-Ibu / PKK',
        host: 'Rumah Ibu Ratna Sari',
        title: 'Persiapan Posyandu Melati & Paket Gizi Balita November',
        date: '2026-11-09',
        time: '16:00 – 17:30 WIB',
        location: 'Blok B-10 (Rumah Ibu Ratna Sari)',
        leader: 'Ibu Ratna Sari',
        noteTaker: 'Ibu Dewi Kartika',
        attendeesCount: 11,
        agendaTopics:
          'Pendataan balita & lansia penerima cek kesehatan, koordinasi kader PKK dengan bidan Puskesmas, serta menu PMT.',
        decisions:
          '1. Posyandu & cek gula darah lansia digelar pukul 08:30–11:30 WIB.\n2. Kader menyiapkan 28 paket makanan tambahan bergizi untuk balita terdaftar.\n3. Warga lansia diimbau membawa buku pemeriksaan atau kartu berobat.',
        createdAt: '2026-11-09T11:00:00.000Z',
      },
      {
        id: 'not-4',
        referenceCode: 'NOT-2026-11-04',
        divisionId: 'Musyawarah Pengurus',
        host: 'Rumah Bpk. Agus Santoso',
        title: 'Survei Penggantian Lampu PJU Gang Anggrek Blok C',
        date: '2026-11-06',
        time: '19:30 – 20:45 WIB',
        location: 'Blok C-04 (Rumah Bpk. Agus Santoso)',
        leader: 'Bpk. Agus Santoso',
        noteTaker: 'Bpk. Bambang Sutrisno',
        attendeesCount: 9,
        agendaTopics:
          'Tindak lanjut usulan warga USL-2026-014 terkait 4 titik lampu PJU mati dan pengecekan kabel tiang penerangan.',
        decisions:
          '1. Mengganti 4 unit lampu LED PJU 40W lengkap dengan sensor otomatis.\n2. Pekerjaan dijadwalkan selesai dalam pekan ketiga November.\n3. Anggaran dicatat transparan pada laporan warga.',
        createdAt: '2026-11-06T14:00:00.000Z',
      },
    ],
    notifications: [],
    alerts: [],
  };

  const bootstrapped = bootstrapDivisionReportsFromTreasury(
    seed.treasury,
    seed.divisions
  );
  seed.divisionReports = bootstrapped.reports;
  seed.treasury = bootstrapped.treasury;
  return seed;
}

function recalculateReportsAndSyncTreasury(
  rawReports: DivisionCashReport[],
  existingTreasury: TreasuryTransaction[],
  divisions: DivisionInfo[]
): {
  reports: DivisionCashReport[];
  treasury: TreasuryTransaction[];
} {
  const chronological = [...rawReports].sort((a, b) => {
    const mCmp = a.monthKey.localeCompare(b.monthKey);
    if (mCmp !== 0) return mCmp;
    const dCmp = a.date.localeCompare(b.date);
    if (dCmp !== 0) return dCmp;
    return a.updatedAt.localeCompare(b.updatedAt);
  });

  const prevClosingByDiv = new Map<string, number>();
  const computed = chronological.map((rep) => {
    const prevClosing = prevClosingByDiv.get(rep.divisionId) ?? 0;
    const openingBalance = rep.openingBalanceOverride
      ? Math.round(rep.openingBalance || 0)
      : prevClosing;
    const totalIncome = rep.incomes.reduce((s, item) => s + (item.amount || 0), 0);
    const totalExpense = rep.expenses.reduce((s, item) => s + (item.amount || 0), 0);
    const closingBalance = openingBalance + totalIncome - totalExpense;
    prevClosingByDiv.set(rep.divisionId, closingBalance);
    return {
      ...rep,
      openingBalance,
      closingBalance,
    };
  });

  const sortedNewest = [...computed].sort((a, b) => {
    const dCmp = b.date.localeCompare(a.date);
    if (dCmp !== 0) return dCmp;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const standaloneTransactions = existingTreasury.filter((t) => !t.reportId);
  const reportTransactions: TreasuryTransaction[] = [];

  for (const rep of sortedNewest) {
    const division = divisions.find((d) => d.id === rep.divisionId);
    const prefix =
      (division?.shortName || rep.divisionId)
        .replace(/[^a-zA-Z]/g, '')
        .slice(0, 3)
        .toUpperCase() || 'KAS';

    rep.incomes.forEach((line, idx) => {
      reportTransactions.push({
        id: `${rep.id}-in-${line.id || idx + 1}`,
        reportId: rep.id,
        divisionId: rep.divisionId,
        date: rep.date,
        description: line.description,
        type: 'pemasukan',
        amount: line.amount,
        recordedBy: rep.recordedBy,
        referenceCode: `${rep.referenceCode || `LAP-${prefix}`}-M${idx + 1}`,
      });
    });

    rep.expenses.forEach((line, idx) => {
      reportTransactions.push({
        id: `${rep.id}-out-${line.id || idx + 1}`,
        reportId: rep.id,
        divisionId: rep.divisionId,
        date: rep.date,
        description: line.description,
        type: 'pengeluaran',
        amount: line.amount,
        recordedBy: rep.recordedBy,
        referenceCode: `${rep.referenceCode || `LAP-${prefix}`}-K${idx + 1}`,
      });
    });
  }

  const treasury = [...reportTransactions, ...standaloneTransactions].sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  return {
    reports: sortedNewest,
    treasury,
  };
}

function bootstrapDivisionReportsFromTreasury(
  treasury: TreasuryTransaction[],
  divisions: DivisionInfo[]
): {
  reports: DivisionCashReport[];
  treasury: TreasuryTransaction[];
} {
  const groups = new Map<string, TreasuryTransaction[]>();
  for (const trx of treasury) {
    const monthKey = (trx.date || '').slice(0, 7);
    if (!monthKey) continue;
    const key = `${trx.divisionId}__${monthKey}`;
    const list = groups.get(key) || [];
    list.push(trx);
    groups.set(key, list);
  }

  const rawReports: DivisionCashReport[] = [];
  let seq = 1;
  for (const [key, items] of groups.entries()) {
    const [divisionId, monthKey] = key.split('__');
    const sortedItems = [...items].sort((a, b) => b.date.localeCompare(a.date));
    const latestDate = sortedItems[0]?.date || `${monthKey}-15`;
    const incomes: CashEntryLine[] = sortedItems
      .filter((t) => t.type === 'pemasukan')
      .map((t, idx) => ({
        id: `in-${seq}-${idx + 1}`,
        amount: t.amount,
        description: t.description,
      }));
    const expenses: CashEntryLine[] = sortedItems
      .filter((t) => t.type === 'pengeluaran')
      .map((t, idx) => ({
        id: `out-${seq}-${idx + 1}`,
        amount: t.amount,
        description: t.description,
      }));
    const division = divisions.find((d) => d.id === divisionId);
    const prefix =
      (division?.shortName || divisionId)
        .replace(/[^a-zA-Z]/g, '')
        .slice(0, 3)
        .toUpperCase() || 'KAS';

    rawReports.push({
      id: `rep-${divisionId}-${monthKey}`,
      divisionId,
      monthKey,
      date: latestDate,
      openingBalance: 0,
      openingBalanceOverride: false,
      incomes,
      expenses,
      closingBalance: 0,
      notes: '',
      recordedBy: sortedItems[0]?.recordedBy || 'Bendahara RT',
      referenceCode: `LAP-${prefix}-${monthKey.replace('-', '')}`,
      updatedAt: `${latestDate}T12:00:00.000Z`,
    });
    seq += 1;
  }

  return recalculateReportsAndSyncTreasury(rawReports, [], divisions);
}

const ALLOWED_NOTIFICATION_TYPES = new Set<NotificationItem['type']>([
  'agenda_new',
  'proposal_new',
  'proposal_status',
  'treasury_new',
]);

function normalizeLoadedState(parsed: RtSnapshotState): {
  normalized: RtSnapshotState;
  mutated: boolean;
} {
  const seedRef = createSeedState();
  let mutated = false;
  if (!parsed.siteSettings || !parsed.siteSettings.webTitle) {
    parsed.siteSettings = seedRef.siteSettings;
    mutated = true;
  } else {
    if (typeof parsed.siteSettings.hotlineNumber !== 'string') {
      parsed.siteSettings = {
        ...parsed.siteSettings,
        hotlineNumber: seedRef.siteSettings.hotlineNumber,
      };
      mutated = true;
    }
    if (typeof parsed.siteSettings.hotlineLabel !== 'string' || !parsed.siteSettings.hotlineLabel.trim()) {
      parsed.siteSettings = {
        ...parsed.siteSettings,
        hotlineLabel: seedRef.siteSettings.hotlineLabel,
      };
      mutated = true;
    }
    if (typeof parsed.siteSettings.instagramUrl !== 'string') {
      parsed.siteSettings = {
        ...parsed.siteSettings,
        instagramUrl: seedRef.siteSettings.instagramUrl,
      };
      mutated = true;
    }
    if (typeof parsed.siteSettings.tiktokUrl !== 'string') {
      parsed.siteSettings = {
        ...parsed.siteSettings,
        tiktokUrl: seedRef.siteSettings.tiktokUrl,
      };
      mutated = true;
    }
    if (typeof parsed.siteSettings.youtubeUrl !== 'string') {
      parsed.siteSettings = {
        ...parsed.siteSettings,
        youtubeUrl: seedRef.siteSettings.youtubeUrl,
      };
      mutated = true;
    }
  }
  if (!parsed.hero || !parsed.hero.title) {
    parsed.hero = seedRef.hero;
    mutated = true;
  }
  if (!Array.isArray(parsed.news)) {
    parsed.news = seedRef.news;
    mutated = true;
  }
  if (!Array.isArray(parsed.notulen)) {
    parsed.notulen = seedRef.notulen;
    mutated = true;
  } else {
    parsed.notulen = parsed.notulen.map((item) => {
      if (item.host) return item;
      const seedMatch = seedRef.notulen.find((s) => s.id === item.id);
      if (seedMatch) {
        mutated = true;
        return {
          ...item,
          host: seedMatch.host,
          divisionId: item.divisionId && !['kebersihan', 'keamanan', 'sosial', 'pemuda', 'infrastruktur'].includes(item.divisionId)
            ? item.divisionId
            : seedMatch.divisionId,
        };
      }
      return item;
    });
  }
  if (!Array.isArray(parsed.officials) || parsed.officials.length === 0) {
    parsed.officials = seedRef.officials;
    mutated = true;
  } else {
    parsed.officials = parsed.officials.map((off) => {
      if (off.photoUrl) return off;
      const match = seedRef.officials.find((s) => s.id === off.id);
      if (match?.photoUrl) {
        mutated = true;
        return { ...off, photoUrl: match.photoUrl };
      }
      return off;
    });
  }
  if (parsed.officialsSortMode !== 'manual' && parsed.officialsSortMode !== 'auto') {
    parsed.officialsSortMode = 'auto';
    mutated = true;
  }
  if (parsed.officialsSortMode === 'auto' && parsed.officials.length > 1) {
    const sorted = sortOfficialsByHierarchy(parsed.officials);
    const changed = sorted.some((o, i) => o.id !== parsed.officials[i]?.id);
    if (changed) {
      parsed.officials = sorted;
      mutated = true;
    }
  }
  if (!Array.isArray(parsed.pkkMembers)) {
    parsed.pkkMembers = seedRef.pkkMembers || [];
    mutated = true;
  }
  parsed.divisions = parsed.divisions.map((div) => {
    if (div.photoUrl) return div;
    const match = seedRef.divisions.find((s) => s.id === div.id);
    if (match?.photoUrl) {
      mutated = true;
      return { ...div, photoUrl: match.photoUrl };
    }
    return div;
  });
  if (Array.isArray(parsed.activities) && parsed.activities.length > 0) {
    const LEGACY_ACT_IDS = new Set(['act-1', 'act-2', 'act-3']);
    const cleanedActivities = parsed.activities.filter((act) => !LEGACY_ACT_IDS.has(act.id));
    if (cleanedActivities.length !== parsed.activities.length) {
      parsed.activities = cleanedActivities;
      mutated = true;
    }
  }
  if (Array.isArray(parsed.agenda)) {
    const LEGACY_SEED_AGENDAS: Record<string, string> = {
      'agd-1': 'Kerja Bakti Drainase & Penanaman Pohon',
      'agd-2': 'Posyandu Balita & Cek Kesehatan Lansia',
      'agd-3': 'Senam Pagi Bersama & Sarapan Sehat Warga',
      'agd-4': 'Musyawarah Warga & Laporan Kas Akhir Bulan',
    };
    const cleanedAgenda = parsed.agenda.filter(
      (agd) => LEGACY_SEED_AGENDAS[agd.id] !== agd.title
    );
    if (cleanedAgenda.length !== parsed.agenda.length) {
      parsed.agenda = cleanedAgenda;
      mutated = true;
    }

    parsed.agenda = parsed.agenda.map((agd) => {
      const desc = agd.description.replace(/Harmoni/gi, 'Dinoyo');
      const loc = agd.location.replace(/Harmoni/gi, 'Dinoyo');
      let next = agd;
      if (desc !== agd.description || loc !== agd.location) {
        mutated = true;
        next = { ...next, description: desc, location: loc };
      }
      if (Array.isArray(next.attendees)) return next;
      mutated = true;
      return { ...next, attendees: [] };
    });
  }
  if (Array.isArray(parsed.proposals)) {
    const LEGACY_SEED_PROPOSALS: Record<
      string,
      { title: string; code: string }
    > = {
      'prop-1': {
        title: 'Penggantian 4 Titik Lampu Penerangan Jalan Umum (PJU) di Gang Anggrek Blok C',
        code: 'USL-2026-014',
      },
      'prop-2': {
        title: 'Penambahan Tempat Sampah Terpilah (Organik & Anorganik) di Taman Tengah',
        code: 'USL-2026-015',
      },
      'prop-3': {
        title: 'Pengadaan Cermin Cembung Lalu Lintas di Pertigaan Blok B',
        code: 'USL-2026-016',
      },
      'prop-4': {
        title: 'Perbaikan Papan Pengumuman & Atap Teras Balai Warga',
        code: 'USL-2026-017',
      },
    };
    const cleanedProposals = parsed.proposals.filter((p) => {
      const legacy = LEGACY_SEED_PROPOSALS[p.id];
      if (!legacy) return true;
      if (legacy.title === p.title || legacy.code === p.code) return false;
      return true;
    });
    if (cleanedProposals.length !== parsed.proposals.length) {
      parsed.proposals = cleanedProposals;
      mutated = true;
    }
  }
  if (!Array.isArray(parsed.notifications)) {
    parsed.notifications = seedRef.notifications;
    mutated = true;
  } else {
    const LEGACY_SEED_NOTIFS: Record<string, string> = {
      'notif-1': 'Progress Usulan USL-2026-014 Diperbarui',
      'notif-2': 'Usulan USL-2026-016 Sedang Ditinjau',
      'notif-3': 'Usulan USL-2026-015 Disetujui Pengurus',
    };
    const filteredNotifications = parsed.notifications.filter(
      (n) =>
        ALLOWED_NOTIFICATION_TYPES.has(n.type) &&
        LEGACY_SEED_NOTIFS[n.id] !== n.title
    );
    if (filteredNotifications.length !== parsed.notifications.length) {
      parsed.notifications = filteredNotifications;
      mutated = true;
    }
  }
  if (!Array.isArray(parsed.alerts)) {
    parsed.alerts = [];
    mutated = true;
  }
  if (!Array.isArray(parsed.divisionReports)) {
    const bootstrapped = bootstrapDivisionReportsFromTreasury(
      Array.isArray(parsed.treasury) ? parsed.treasury : [],
      parsed.divisions || []
    );
    parsed.divisionReports = bootstrapped.reports;
    parsed.treasury = bootstrapped.treasury;
    mutated = true;
  }
  return { normalized: parsed, mutated };
}

function loadState(): RtSnapshotState {
  if (isSupabaseActive() || IS_SERVERLESS) {
    return createSeedState();
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as RtSnapshotState;
      if (parsed && Array.isArray(parsed.proposals) && Array.isArray(parsed.divisions)) {
        const { normalized, mutated } = normalizeLoadedState(parsed);
        if (mutated) {
          saveState(normalized);
        }
        return normalized;
      }
    }
  } catch (err) {
    console.error('Failed to load rt-state.json, initializing seed state:', err);
  }
  const seed = createSeedState();
  saveState(seed);
  return seed;
}

function saveState(nextState: RtSnapshotState): void {
  dirtyState = true;
  if (isSupabaseActive() || IS_SERVERLESS) {
    return;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(nextState, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist rt-state.json:', err);
  }
}

let state: RtSnapshotState = loadState();

// --- Auth & Session Store (Isolated from public RtSnapshotState) ---
interface StoredAuthUser extends AuthUser {
  passwordHash: string;
}

interface AuthStoreData {
  sessionSecret: string;
  users: StoredAuthUser[];
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function createSeedAuthStore(): AuthStoreData {
  const now = new Date().toISOString();
  return {
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    users: [
      {
        id: 'usr-superadmin',
        username: 'superadmin',
        role: 'superadmin',
        displayName: 'Superadmin Portal RT 01',
        position: 'Superadmin Sistem',
        active: true,
        createdAt: now,
        passwordHash: hashPassword('superadmin123'),
      },
      {
        id: 'usr-pengurus-1',
        username: 'pengurus1',
        role: 'pengurus',
        displayName: 'Bpk. H. Ahmad Fauzi',
        position: 'Ketua RT 01',
        active: true,
        createdAt: now,
        passwordHash: hashPassword('pengurus123'),
      },
    ],
  };
}

function saveAuthStore(store: AuthStoreData): void {
  dirtyAuth = true;
  if (isSupabaseActive() || IS_SERVERLESS) {
    return;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(AUTH_FILE, JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist rt-auth.json:', err);
  }
}

function loadAuthStore(): AuthStoreData {
  if (isSupabaseActive() || IS_SERVERLESS) {
    return createSeedAuthStore();
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(AUTH_FILE)) {
      const raw = fs.readFileSync(AUTH_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as AuthStoreData;
      if (parsed && typeof parsed.sessionSecret === 'string' && Array.isArray(parsed.users)) {
        const hasSuperadmin = parsed.users.some((u) => u.role === 'superadmin');
        if (!hasSuperadmin) {
          const seed = createSeedAuthStore();
          parsed.users.unshift(seed.users[0]);
          saveAuthStore(parsed);
        }
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to load rt-auth.json, creating seed store:', err);
  }
  const seed = createSeedAuthStore();
  saveAuthStore(seed);
  return seed;
}

let authStore: AuthStoreData = loadAuthStore();

// --- Private Letters & Signatures Store (Strictly Isolated from public RtSnapshotState) ---
const VALID_LETTER_CODES = new Set<LetterCode>([
  'SK-KTP',
  'SK-KK',
  'SK-DOM',
  'SK-USAHA',
  'SK-TM',
  'SK-AHLI',
  'SK-KEL',
  'SK-SKCK',
  'UND',
  'PMB',
  'SK-KEP',
]);

function isSafeLetterImageUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 1_200_000) return false;
  if (trimmed.startsWith('/assets/')) return true;
  if (/^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  if (/^https:\/\/[^\s]+$/i.test(trimmed)) return true;
  return false;
}

function clampOverlayPlacement(
  raw: unknown,
  fallback: OverlayPlacement
): OverlayPlacement {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<OverlayPlacement>;
  const offsetX =
    typeof obj.offsetX === 'number' && Number.isFinite(obj.offsetX)
      ? Math.max(-60, Math.min(60, obj.offsetX))
      : fallback.offsetX;
  const offsetY =
    typeof obj.offsetY === 'number' && Number.isFinite(obj.offsetY)
      ? Math.max(-40, Math.min(40, obj.offsetY))
      : fallback.offsetY;
  const scale =
    typeof obj.scale === 'number' && Number.isFinite(obj.scale)
      ? Math.max(40, Math.min(300, obj.scale))
      : fallback.scale;
  return { offsetX, offsetY, scale };
}

function normalizeLetterSettings(raw: unknown): LetterSettings {
  const def = createDefaultLetterSettings();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Partial<LetterSettings>;
  const rawKop = obj.kop || ({} as Partial<LetterSettings['kop']>);

  const startMap: Record<string, number> = {};
  if (obj.startNumberByYear && typeof obj.startNumberByYear === 'object') {
    for (const [yr, val] of Object.entries(obj.startNumberByYear)) {
      if (/^\d{4}$/.test(yr)) {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 1 && n <= 999999) {
          startMap[yr] = Math.floor(n);
        }
      }
    }
  }

  return {
    kop: {
      logoLeftUrl: isSafeLetterImageUrl(rawKop.logoLeftUrl)
        ? String(rawKop.logoLeftUrl).trim()
        : def.kop.logoLeftUrl,
      logoRightUrl: isSafeLetterImageUrl(rawKop.logoRightUrl)
        ? String(rawKop.logoRightUrl).trim()
        : def.kop.logoRightUrl,
      line1:
        typeof rawKop.line1 === 'string'
          ? rawKop.line1.trim().slice(0, 120)
          : def.kop.line1,
      line2:
        typeof rawKop.line2 === 'string'
          ? rawKop.line2.trim().slice(0, 120)
          : def.kop.line2,
      line3:
        typeof rawKop.line3 === 'string'
          ? rawKop.line3.trim().slice(0, 120)
          : def.kop.line3,
      motto:
        typeof rawKop.motto === 'string'
          ? rawKop.motto.trim().slice(0, 200)
          : def.kop.motto,
      bottomMarginMm:
        typeof rawKop.bottomMarginMm === 'number' && Number.isFinite(rawKop.bottomMarginMm)
          ? Math.max(0, Math.min(25, Math.round(rawKop.bottomMarginMm)))
          : def.kop.bottomMarginMm,
    },
    regionTag:
      typeof obj.regionTag === 'string' && obj.regionTag.trim()
        ? obj.regionTag.trim().slice(0, 40)
        : def.regionTag,
    cityName:
      typeof obj.cityName === 'string' && obj.cityName.trim()
        ? obj.cityName.trim().slice(0, 60)
        : def.cityName,
    ketuaName:
      typeof obj.ketuaName === 'string'
        ? obj.ketuaName.trim().slice(0, 80)
        : def.ketuaName,
    sekretarisName:
      typeof obj.sekretarisName === 'string'
        ? obj.sekretarisName.trim().slice(0, 80)
        : def.sekretarisName,
    ketuaSignatureUrl: isSafeLetterImageUrl(obj.ketuaSignatureUrl)
      ? String(obj.ketuaSignatureUrl).trim()
      : '',
    sekretarisSignatureUrl: isSafeLetterImageUrl(obj.sekretarisSignatureUrl)
      ? String(obj.sekretarisSignatureUrl).trim()
      : '',
    stampImageUrl: isSafeLetterImageUrl(obj.stampImageUrl)
      ? String(obj.stampImageUrl).trim()
      : '',
    ketuaPlacement: clampOverlayPlacement(obj.ketuaPlacement, def.ketuaPlacement),
    sekretarisPlacement: clampOverlayPlacement(
      obj.sekretarisPlacement,
      def.sekretarisPlacement
    ),
    stampPlacement: clampOverlayPlacement(obj.stampPlacement, def.stampPlacement),
    startNumberByYear: startMap,
  };
}

function createSeedLettersStore(): LettersWorkspacePayload {
  return {
    settings: createDefaultLetterSettings(),
    letters: [],
  };
}

function saveLettersStore(store: LettersWorkspacePayload): void {
  dirtyLetters = true;
  if (isSupabaseActive() || IS_SERVERLESS) {
    return;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(LETTERS_FILE, JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist rt-letters.json:', err);
  }
}

function loadLettersStore(): LettersWorkspacePayload {
  if (isSupabaseActive() || IS_SERVERLESS) {
    return createSeedLettersStore();
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(LETTERS_FILE)) {
      const raw = fs.readFileSync(LETTERS_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<LettersWorkspacePayload>;
      if (parsed && typeof parsed === 'object') {
        return {
          settings: normalizeLetterSettings(parsed.settings),
          letters: Array.isArray(parsed.letters) ? parsed.letters : [],
        };
      }
    }
  } catch (err) {
    console.error('Failed to load rt-letters.json, initializing clean store:', err);
  }
  const seed = createSeedLettersStore();
  saveLettersStore(seed);
  return seed;
}

let lettersStore: LettersWorkspacePayload = loadLettersStore();

interface SupabaseAuthUserRow {
  id: string;
  username: string;
  password_hash: string;
  role: AuthRole;
  display_name: string;
  position: string;
  active: boolean;
  permissions?: PengurusPermission[] | null;
  created_at: string;
  updated_at?: string | null;
}

async function syncFromSupabase(): Promise<void> {
  if (!supabaseAdmin) return;

  const { data: stateRow, error: stateErr } = await supabaseAdmin
    .from('rt_app_state')
    .select('data')
    .eq('id', 'main')
    .maybeSingle();

  if (stateErr) {
    throw new Error(`Supabase rt_app_state read error: ${stateErr.message}`);
  }

  if (stateRow?.data) {
    const parsed = stateRow.data as RtSnapshotState;
    const { normalized, mutated } = normalizeLoadedState(parsed);
    state = normalized;
    if (mutated) {
      await supabaseAdmin
        .from('rt_app_state')
        .upsert(
          { id: 'main', data: normalized, updated_at: new Date().toISOString() },
          { onConflict: 'id' }
        );
    }
  } else {
    const seed = createSeedState();
    state = seed;
    await supabaseAdmin
      .from('rt_app_state')
      .upsert(
        { id: 'main', data: seed, updated_at: new Date().toISOString() },
        { onConflict: 'id' }
      );
  }

  const { data: userRows, error: userErr } = await supabaseAdmin
    .from('rt_auth_users')
    .select('*')
    .order('created_at', { ascending: true });

  if (userErr) {
    throw new Error(`Supabase rt_auth_users read error: ${userErr.message}`);
  }

  let fallbackPermMap: Record<string, PengurusPermission[]> = {};
  const hasNativePermCol =
    Array.isArray(userRows) &&
    userRows.some((r) => Object.prototype.hasOwnProperty.call(r, 'permissions'));

  if (!hasNativePermCol) {
    const { data: permRow } = await supabaseAdmin
      .from('rt_app_state')
      .select('data')
      .eq('id', 'auth_permissions')
      .maybeSingle();
    if (permRow?.data && typeof permRow.data === 'object') {
      fallbackPermMap = permRow.data as Record<string, PengurusPermission[]>;
    }
  }

  if (userRows && userRows.length > 0) {
    authStore.users = (userRows as SupabaseAuthUserRow[]).map((r) => {
      const rawPerms = hasNativePermCol ? r.permissions : fallbackPermMap[r.id];
      const normalizedPerms = normalizePermissions(rawPerms);
      return {
        id: r.id,
        username: r.username,
        passwordHash: r.password_hash,
        role: r.role,
        permissions: r.role === 'superadmin' ? undefined : normalizedPerms,
        displayName: r.display_name,
        position: r.position,
        active: r.active,
        createdAt: r.created_at,
        updatedAt: r.updated_at || undefined,
      };
    });
  } else {
    const seedAuth = createSeedAuthStore();
    authStore.users = seedAuth.users;
    await persistAuthUsersToSupabase(seedAuth.users);
  }

  // Load private letters & signatures store (isolated table with service_role-only RLS)
  const { data: lettersRow, error: lettersErr } = await supabaseAdmin
    .from('rt_letters_store')
    .select('data')
    .eq('id', 'main')
    .maybeSingle();

  if (lettersErr) {
    if (
      /does not exist|schema cache|Could not find the table|permission denied/i.test(
        lettersErr.message
      )
    ) {
      lettersTableMissing = true;
    } else {
      throw new Error(`Supabase rt_letters_store read error: ${lettersErr.message}`);
    }
  } else {
    lettersTableMissing = false;
    if (lettersRow?.data && typeof lettersRow.data === 'object') {
      const parsedLetters = lettersRow.data as Partial<LettersWorkspacePayload>;
      lettersStore = {
        settings: normalizeLetterSettings(parsedLetters.settings),
        letters: Array.isArray(parsedLetters.letters) ? parsedLetters.letters : [],
      };
    } else {
      const seedLetters = createSeedLettersStore();
      lettersStore = seedLetters;
      await supabaseAdmin
        .from('rt_letters_store')
        .upsert(
          { id: 'main', data: seedLetters, updated_at: new Date().toISOString() },
          { onConflict: 'id' }
        );
    }
  }

  dirtyState = false;
  dirtyAuth = false;
  dirtyLetters = false;
}

async function persistAuthUsersToSupabase(users: StoredAuthUser[]): Promise<void> {
  if (!supabaseAdmin) return;
  const rowsWithPerms: SupabaseAuthUserRow[] = users.map((u) => ({
    id: u.id,
    username: u.username,
    password_hash: u.passwordHash,
    role: u.role,
    display_name: u.displayName,
    position: u.position,
    active: u.active,
    permissions:
      u.role === 'superadmin'
        ? null
        : Array.isArray(u.permissions)
          ? u.permissions
          : null,
    created_at: u.createdAt,
    updated_at: u.updatedAt || null,
  }));

  let usedFallbackPermStorage = false;
  if (rowsWithPerms.length > 0) {
    const { error: upsertErr } = await supabaseAdmin
      .from('rt_auth_users')
      .upsert(rowsWithPerms, { onConflict: 'id' });
    if (upsertErr) {
      if (/permissions|column|schema cache/i.test(upsertErr.message)) {
        usedFallbackPermStorage = true;
        const rowsNoPerms = rowsWithPerms.map(
          ({ permissions: _ignoredPerm, ...rest }) => rest
        );
        const { error: retryErr } = await supabaseAdmin
          .from('rt_auth_users')
          .upsert(rowsNoPerms, { onConflict: 'id' });
        if (retryErr) {
          throw new Error(`Supabase rt_auth_users upsert error: ${retryErr.message}`);
        }
      } else {
        throw new Error(`Supabase rt_auth_users upsert error: ${upsertErr.message}`);
      }
    }
  }

  if (usedFallbackPermStorage) {
    const permMap: Record<string, PengurusPermission[]> = {};
    for (const u of users) {
      if (u.role === 'pengurus' && Array.isArray(u.permissions)) {
        permMap[u.id] = u.permissions;
      }
    }
    const { error: permSaveErr } = await supabaseAdmin
      .from('rt_app_state')
      .upsert(
        { id: 'auth_permissions', data: permMap, updated_at: new Date().toISOString() },
        { onConflict: 'id' }
      );
    if (permSaveErr) {
      throw new Error(`Supabase auth_permissions upsert error: ${permSaveErr.message}`);
    }
  }

  const { data: existingIds } = await supabaseAdmin
    .from('rt_auth_users')
    .select('id');
  const keepSet = new Set(users.map((u) => u.id));
  const idsToDelete = (existingIds || [])
    .map((r: { id: string }) => r.id)
    .filter((id: string) => !keepSet.has(id));
  if (idsToDelete.length > 0) {
    const { error: delErr } = await supabaseAdmin
      .from('rt_auth_users')
      .delete()
      .in('id', idsToDelete);
    if (delErr) {
      throw new Error(`Supabase rt_auth_users delete error: ${delErr.message}`);
    }
  }
}

async function flushSupabasePersistence(): Promise<void> {
  if (!supabaseAdmin) return;
  if (dirtyState) {
    const { error } = await supabaseAdmin
      .from('rt_app_state')
      .upsert(
        { id: 'main', data: state, updated_at: new Date().toISOString() },
        { onConflict: 'id' }
      );
    if (error) {
      throw new Error(`Supabase rt_app_state upsert error: ${error.message}`);
    }
    dirtyState = false;
  }
  if (dirtyAuth) {
    await persistAuthUsersToSupabase(authStore.users);
    dirtyAuth = false;
  }
  if (dirtyLetters) {
    if (lettersTableMissing) {
      throw new Error(
        'Tabel Supabase rt_letters_store belum dibuat. Jalankan pembaruan file supabase/schema.sql di SQL Editor Supabase.'
      );
    }
    const { error: lettersSaveErr } = await supabaseAdmin
      .from('rt_letters_store')
      .upsert(
        { id: 'main', data: lettersStore, updated_at: new Date().toISOString() },
        { onConflict: 'id' }
      );
    if (lettersSaveErr) {
      throw new Error(`Supabase rt_letters_store upsert error: ${lettersSaveErr.message}`);
    }
    dirtyLetters = false;
  }
}

function getSigningSecret(): string {
  return process.env.AUTH_SECRET || authStore.sessionSecret;
}

function sanitizeUser(u: StoredAuthUser): AuthUser {
  const { passwordHash: _ignored, permissions, ...rest } = u;
  return {
    ...rest,
    ...(rest.role === 'superadmin'
      ? {}
      : Array.isArray(permissions)
        ? { permissions: normalizePermissions(permissions) || [] }
        : { permissions: [...ALL_PENGURUS_PERMISSIONS] }),
  };
}

const TOKEN_COOKIE_NAME = 'portal_warga_token';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function signAuthToken(user: StoredAuthUser): string {
  const payload = {
    sub: user.id,
    role: user.role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('hex');
  return `${payloadB64}.${sig}`;
}

function verifyAuthToken(token: string | undefined): StoredAuthUser | null {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  const expectedHex = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('hex');
  const sigBuf = Buffer.from(sigHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf-8')
    ) as { sub?: string; exp?: number };
    if (!decoded.sub || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    const found = authStore.users.find((u) => u.id === decoded.sub && u.active);
    return found || null;
  } catch {
    return null;
  }
}

function extractToken(req: express.Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = cookieHeader.split(';');
    for (const part of cookies) {
      const eqIdx = part.indexOf('=');
      if (eqIdx === -1) continue;
      const key = part.slice(0, eqIdx).trim();
      const val = part.slice(eqIdx + 1).trim();
      if (key === TOKEN_COOKIE_NAME && val) {
        return decodeURIComponent(val);
      }
    }
  }
  return undefined;
}

interface AuthedRequest extends express.Request {
  authUser?: StoredAuthUser;
}

function requirePengurusPermission(
  ...allowedPerms: PengurusPermission[]
): express.RequestHandler {
  return (req: AuthedRequest, res, next) => {
    const user = verifyAuthToken(extractToken(req));
    if (!user) {
      res.status(401).json({ error: 'Silakan login sebagai Pengurus RT atau Superadmin.' });
      return;
    }
    if (user.role !== 'pengurus' && user.role !== 'superadmin') {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    if (
      user.role === 'pengurus' &&
      allowedPerms.length > 0 &&
      !allowedPerms.some((perm) => userHasPermission(user, perm))
    ) {
      res.status(403).json({
        error: 'Akun pengurus Anda tidak memiliki hak akses role untuk fitur ini.',
      });
      return;
    }
    req.authUser = user;
    next();
  };
}

function requireSuperadmin(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
): void {
  const user = verifyAuthToken(extractToken(req));
  if (!user) {
    res.status(401).json({ error: 'Silakan login sebagai Superadmin.' });
    return;
  }
  if (user.role !== 'superadmin') {
    res.status(403).json({ error: 'Hanya Superadmin yang dapat mengakses fitur ini.' });
    return;
  }
  req.authUser = user;
  next();
}

const app = express();
app.use(express.json({ limit: '6mb' }));

// Health endpoint runs before Supabase sync so deployment checks always return diagnostics
app.get('/api/health', async (_req, res) => {
  let dbOk = !isSupabaseActive() && !IS_SERVERLESS;
  let dbError: string | null = supabaseInitError;
  if (IS_SERVERLESS && !USE_SUPABASE) {
    dbOk = false;
    dbError =
      'SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum terisi di Environment Variables Vercel (Production).';
  } else if (isSupabaseActive() && supabaseAdmin) {
    try {
      await syncFromSupabase();
      dbOk = true;
    } catch (err) {
      dbOk = false;
      dbError = err instanceof Error ? err.message : 'Unknown Supabase error';
    }
  }
  const fcmTokens = await listFcmTokens().catch(() => []);
  res.json({
    ok: dbOk,
    storage: isSupabaseActive() ? 'supabase' : 'local-json',
    serverless: IS_SERVERLESS,
    hasSupabaseUrl: Boolean(SUPABASE_URL),
    hasServiceRoleKey: Boolean(SUPABASE_SERVICE_ROLE_KEY),
    keyFormat: SUPABASE_SERVICE_ROLE_KEY
      ? `${SUPABASE_SERVICE_ROLE_KEY.slice(0, 6)}...(${SUPABASE_SERVICE_ROLE_KEY.length} chars)`
      : null,
    dbError,
    fcmConfigured: Boolean(fcmMessaging),
    fcmWebReady: getFcmWebConfig().webPushReady,
    fcmRegisteredDevices: fcmTokens.length,
    fcmInitError,
    lastFcmDiagnostic,
    clients: wss?.clients.size || 0,
  });
});

// Dynamic Firebase Messaging Service Worker (reads env config cleanly on Vercel & local dev)
app.get(['/firebase-messaging-sw.js', '/api/push/sw'], (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

  const { webPushReady, firebaseConfig } = getFcmWebConfig();
  if (!webPushReady || !firebaseConfig) {
    res.send(`
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
`);
    return;
  }

  const iconUrl = '/assets/aistudio/500309821_1300971965363211_2221899409798109426_n__1__55125c15.png';
  res.send(`
importScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-messaging-compat.js');

firebase.initializeApp(${JSON.stringify(firebaseConfig)});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  // Jika payload.notification ada, SDK browser FCM sudah menampilkannya secara otomatis.
  if (payload && payload.notification) return;
  const data = (payload && payload.data) || {};
  const title = data.title || 'Portal Warga RT 01 Dinoyo';
  const body = data.body || 'Ada pembaruan baru di Portal Warga.';
  const isUrgent = data.type === 'urgent_alert';
  self.registration.showNotification(title, {
    body,
    icon: '${iconUrl}',
    badge: '${iconUrl}',
    requireInteraction: isUrgent,
    renotify: isUrgent,
    tag: data.alertId || undefined,
    data,
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawData = event.notification.data || {};
  const fcmData = (rawData.FCM_MSG && rawData.FCM_MSG.data) || rawData;
  const targetPath = fcmData.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({ type: 'PORTAL_NAVIGATE', url: targetPath });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetPath);
      }
    })
  );
});
`);
});

app.get('/api/push/config', (_req, res) => {
  res.json(getFcmWebConfig());
});

app.post('/api/push/subscribe', async (req, res) => {
  const body = (req.body || {}) as Partial<{
    token: string;
    platform: 'web' | 'android' | 'ios';
  }>;
  const token = (body.token || '').trim();
  const platform =
    body.platform === 'android' || body.platform === 'ios' ? body.platform : 'web';

  if (token.length < 20 || token.length > 4096) {
    res.status(400).json({ error: 'Token FCM perangkat tidak valid.' });
    return;
  }

  try {
    await upsertFcmToken(token, platform, req.headers['user-agent']);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal menyimpan token notifikasi perangkat.',
    });
  }
});

app.post('/api/push/unsubscribe', async (req, res) => {
  const body = (req.body || {}) as Partial<{ token: string }>;
  const token = (body.token || '').trim();
  if (!token) {
    res.json({ ok: true });
    return;
  }

  try {
    await deleteFcmTokens([token]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal menghapus token notifikasi perangkat.',
    });
  }
});

app.post('/api/push/test-self', async (req, res) => {
  const body = (req.body || {}) as Partial<{ token: string }>;
  const token = (body.token || '').trim();
  if (token.length < 20) {
    res.status(400).json({ error: 'Token perangkat tidak ditemukan. Coba aktifkan ulang notifikasi.' });
    return;
  }
  if (!fcmMessaging) {
    res.status(500).json({
      error:
        fcmInitError ||
        'Firebase Admin SDK belum aktif di server (FIREBASE_SERVICE_ACCOUNT_JSON atau FIREBASE_PRIVATE_KEY belum terisi di Vercel).',
    });
    return;
  }

  const httpsOrigin = resolvePublicHttpsOrigin(req);
  const iconPath = '/assets/aistudio/500309821_1300971965363211_2221899409798109426_n__1__55125c15.png';
  const iconUrl = httpsOrigin ? `${httpsOrigin}${iconPath}` : iconPath;

  try {
    const messageId = await fcmMessaging.send({
      token,
      notification: {
        title: 'Tes Notifikasi Portal Warga',
        body: 'Notifikasi push FCM ke perangkat ini sudah terhubung dengan baik.',
      },
      data: {
        type: 'agenda_new',
        url: '/?tab=agenda',
        forceDisplay: '1',
        title: 'Tes Notifikasi Portal Warga',
        body: 'Notifikasi push FCM ke perangkat ini sudah terhubung dengan baik.',
      },
      webpush: {
        headers: {
          Urgency: 'high',
        },
        ...(httpsOrigin
          ? {
              fcmOptions: {
                link: `${httpsOrigin}/?tab=agenda`,
              },
            }
          : {}),
        notification: {
          title: 'Tes Notifikasi Portal Warga',
          body: 'Notifikasi push FCM ke perangkat ini sudah terhubung dengan baik.',
          icon: iconUrl,
          badge: iconUrl,
          tag: 'portal-warga-test',
        },
      },
    });
    res.json({ ok: true, messageId });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Gagal mengirim tes notifikasi FCM.';
    res.status(500).json({ error: rawMsg });
  }
});

// Lightweight keep-alive endpoint for Vercel Cron to prevent Supabase Free tier auto-pause
app.get('/api/cron/keepalive', async (req, res) => {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    res.status(401).json({ ok: false, error: 'Unauthorized cron request.' });
    return;
  }

  const pingedAt = new Date().toISOString();
  if (!isSupabaseActive() || !supabaseAdmin) {
    res.status(IS_SERVERLESS ? 500 : 200).json({
      ok: !IS_SERVERLESS,
      pingedAt,
      storage: isSupabaseActive() ? 'supabase' : 'local-json',
      message: supabaseInitError || 'Supabase belum dikonfigurasi.',
    });
    return;
  }

  try {
    const { error } = await supabaseAdmin
      .from('rt_app_state')
      .select('id')
      .eq('id', 'main')
      .limit(1);

    if (error) {
      throw new Error(error.message);
    }

    res.json({
      ok: true,
      pingedAt,
      storage: 'supabase',
      message: 'Supabase keep-alive berhasil.',
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      pingedAt,
      error: err instanceof Error ? err.message : 'Gagal ping Supabase.',
    });
  }
});

if (USE_SUPABASE || IS_SERVERLESS) {
  app.use('/api', async (req, res, next) => {
    const isPublicShareAssetOrHtml =
      req.path === '/index' || /^\/news\/[^/]+\/(?:image|og-)/i.test(req.path);
    if (supabaseFallbackToLocal && !IS_SERVERLESS) {
      next();
      return;
    }
    if (supabaseInitError) {
      if (isPublicShareAssetOrHtml) {
        next();
        return;
      }
      res.status(500).json({ error: supabaseInitError });
      return;
    }
    if (!supabaseAdmin) {
      if (isPublicShareAssetOrHtml) {
        next();
        return;
      }
      res.status(500).json({
        error:
          'Environment Variables SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum terisi di Vercel (Production).',
      });
      return;
    }
    try {
      await syncFromSupabase();
      const origJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (dirtyState || dirtyAuth || dirtyLetters) {
          Promise.resolve()
            .then(() => flushSupabasePersistence())
            .then(() => origJson(body))
            .catch((err) => {
              console.error('Supabase persist failed:', err);
              res.status(500);
              origJson({ error: 'Gagal menyimpan data ke database Supabase.' });
            });
          return res;
        }
        return origJson(body);
      }) as typeof res.json;
      next();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Unknown error';
      if (!IS_SERVERLESS) {
        console.warn(
          `Supabase sync gagal di mode lokal (${rawMsg}). Beralih otomatis ke data/rt-state.json.`
        );
        supabaseFallbackToLocal = true;
        supabaseInitError = rawMsg;
        state = loadState();
        authStore = loadAuthStore();
        lettersStore = loadLettersStore();
        next();
        return;
      }
      console.error('Supabase sync failed:', err);
      let friendly = 'Gagal terhubung ke database Supabase.';
      if (/invalid api key|jwt/i.test(rawMsg)) {
        friendly =
          'SUPABASE_SERVICE_ROLE_KEY tidak valid. Pastikan Anda mengisi nilai key asli dari Supabase (bukan nama variabelnya), lalu Redeploy di Vercel.';
      } else if (/invalid path|invalid url/i.test(rawMsg)) {
        friendly =
          'SUPABASE_URL tidak valid (memiliki path yang salah). Pastikan formatnya hanya https://<project-id>.supabase.co tanpa tambahan path.';
      } else if (/permission denied/i.test(rawMsg)) {
        friendly =
          'Izin tabel Supabase ditolak (permission denied). Jalankan perintah GRANT terbaru di SQL Editor Supabase dan pastikan SUPABASE_SERVICE_ROLE_KEY memakai Secret/service_role key.';
      } else if (/does not exist|schema cache|Could not find the table/i.test(rawMsg)) {
        friendly =
          'Tabel Supabase (rt_app_state / rt_auth_users) belum dibuat. Jalankan isi file supabase/schema.sql di SQL Editor Supabase.';
      } else {
        friendly = `Gagal terhubung ke Supabase: ${rawMsg}`;
      }
      res.status(500).json({ error: friendly });
    }
  });
}

const server = !IS_SERVERLESS ? http.createServer(app) : null;
const wss = server ? new WebSocketServer({ server, path: '/ws' }) : null;

function broadcastEvent(event: RtRealtimeEvent): void {
  if (!wss) return;
  const payload = JSON.stringify(event);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

wss?.on('connection', (ws) => {
  const syncEvent: RtRealtimeEvent = {
    type: 'state:sync',
    payload: state,
  };
  ws.send(JSON.stringify(syncEvent));
});

app.get('/api/state', (_req, res) => {
  res.json(state);
});

// --- Auth & Superadmin Account Management Routes ---
app.post('/api/auth/login', (req, res) => {
  const body = (req.body || {}) as Partial<{ username: string; password: string }>;
  const username = (body.username || '').trim().toLowerCase();
  const password = body.password || '';

  if (!username || !password) {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }

  const found = authStore.users.find((u) => u.username.toLowerCase() === username);
  if (!found || !verifyPassword(password, found.passwordHash)) {
    res.status(401).json({ error: 'Username atau password tidak sesuai.' });
    return;
  }
  if (!found.active) {
    res.status(403).json({ error: 'Akun pengurus ini sedang dinonaktifkan oleh Superadmin.' });
    return;
  }

  const token = signAuthToken(found);
  res.setHeader(
    'Set-Cookie',
    `${TOKEN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
  );
  res.json({ token, user: sanitizeUser(found) });
});

app.post('/api/auth/logout', (_req, res) => {
  res.setHeader(
    'Set-Cookie',
    `${TOKEN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const user = verifyAuthToken(extractToken(req));
  if (!user) {
    res.json({ authenticated: false, user: null });
    return;
  }
  res.json({ authenticated: true, user: sanitizeUser(user) });
});

app.get('/api/admin/users', requireSuperadmin, (_req, res) => {
  const users = authStore.users.map(sanitizeUser);
  res.json({ users });
});

app.post('/api/admin/users', requireSuperadmin, (req, res) => {
  const body = (req.body || {}) as Partial<{
    username: string;
    password: string;
    displayName: string;
    position: string;
    active: boolean;
    role: AuthRole;
    permissions: PengurusPermission[];
  }>;

  const username = (body.username || '').trim().toLowerCase();
  const password = body.password || '';
  const displayName = (body.displayName || '').trim();
  const position = (body.position || '').trim();
  const targetRole: AuthRole = body.role === 'superadmin' ? 'superadmin' : 'pengurus';

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    res.status(400).json({
      error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, garis bawah, atau strip).',
    });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password minimal 6 karakter.' });
    return;
  }
  if (!displayName || !position) {
    res.status(400).json({ error: 'Nama lengkap dan jabatan pengurus wajib diisi.' });
    return;
  }
  if (authStore.users.some((u) => u.username.toLowerCase() === username)) {
    res.status(409).json({ error: `Username "${username}" sudah digunakan.` });
    return;
  }

  let nextPermissions: PengurusPermission[] | undefined;
  if (targetRole === 'pengurus') {
    if (body.permissions !== undefined) {
      const normalized = normalizePermissions(body.permissions) || [];
      if (normalized.length === 0) {
        res.status(400).json({ error: 'Centang minimal 1 role akses untuk akun pengurus.' });
        return;
      }
      nextPermissions = normalized;
    } else {
      nextPermissions = [...ALL_PENGURUS_PERMISSIONS];
    }
  }

  const now = new Date().toISOString();
  const newUser: StoredAuthUser = {
    id: `usr-${Date.now()}`,
    username,
    role: targetRole,
    permissions: nextPermissions,
    displayName: displayName.slice(0, 80),
    position: position.slice(0, 60),
    active: body.active !== false,
    createdAt: now,
    updatedAt: now,
    passwordHash: hashPassword(password),
  };

  authStore.users = [...authStore.users, newUser];
  saveAuthStore(authStore);

  res.status(201).json({ user: sanitizeUser(newUser) });
});

app.patch('/api/admin/users/:id', requireSuperadmin, (req, res) => {
  const { id } = req.params;
  const idx = authStore.users.findIndex((u) => u.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Akun tidak ditemukan.' });
    return;
  }

  const existing = authStore.users[idx];
  const body = (req.body || {}) as Partial<{
    username: string;
    password: string;
    displayName: string;
    position: string;
    active: boolean;
    role: AuthRole;
    permissions: PengurusPermission[];
  }>;

  const nextUsername =
    body.username !== undefined ? body.username.trim().toLowerCase() : existing.username;
  if (!/^[a-z0-9._-]{3,32}$/.test(nextUsername)) {
    res.status(400).json({
      error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, garis bawah, atau strip).',
    });
    return;
  }
  if (
    nextUsername !== existing.username.toLowerCase() &&
    authStore.users.some((u) => u.id !== id && u.username.toLowerCase() === nextUsername)
  ) {
    res.status(409).json({ error: `Username "${nextUsername}" sudah digunakan.` });
    return;
  }

  const nextDisplayName =
    body.displayName !== undefined ? body.displayName.trim() : existing.displayName;
  const nextPosition =
    body.position !== undefined ? body.position.trim() : existing.position;
  if (!nextDisplayName || !nextPosition) {
    res.status(400).json({ error: 'Nama lengkap dan jabatan wajib diisi.' });
    return;
  }

  let nextRole: AuthRole = existing.role;
  if (body.role === 'superadmin' || body.role === 'pengurus') {
    if (existing.id === 'usr-superadmin' && body.role !== 'superadmin') {
      res.status(400).json({ error: 'Akun Superadmin utama tidak dapat diturunkan rolenya.' });
      return;
    }
    const activeSuperadmins = authStore.users.filter(
      (u) => u.role === 'superadmin' && u.active
    );
    if (
      existing.role === 'superadmin' &&
      body.role !== 'superadmin' &&
      activeSuperadmins.length <= 1
    ) {
      res.status(400).json({ error: 'Minimal harus ada 1 akun Superadmin aktif.' });
      return;
    }
    nextRole = body.role;
  }

  let nextPermissions: PengurusPermission[] | undefined = existing.permissions;
  if (nextRole === 'superadmin') {
    nextPermissions = undefined;
  } else if (body.permissions !== undefined) {
    const normalized = normalizePermissions(body.permissions) || [];
    if (normalized.length === 0) {
      res.status(400).json({ error: 'Centang minimal 1 role akses untuk akun pengurus.' });
      return;
    }
    nextPermissions = normalized;
  } else if (!Array.isArray(nextPermissions)) {
    nextPermissions = [...ALL_PENGURUS_PERMISSIONS];
  }

  let nextPasswordHash = existing.passwordHash;
  if (typeof body.password === 'string' && body.password.length > 0) {
    if (body.password.length < 6) {
      res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
      return;
    }
    nextPasswordHash = hashPassword(body.password);
  }

  const nextActive =
    existing.id === 'usr-superadmin' || nextRole === 'superadmin'
      ? true
      : body.active !== undefined
        ? Boolean(body.active)
        : existing.active;

  const updated: StoredAuthUser = {
    ...existing,
    username: nextUsername,
    role: nextRole,
    permissions: nextPermissions,
    displayName: nextDisplayName.slice(0, 80),
    position: nextPosition.slice(0, 60),
    active: nextActive,
    updatedAt: new Date().toISOString(),
    passwordHash: nextPasswordHash,
  };

  authStore.users[idx] = updated;
  saveAuthStore(authStore);

  res.json({ user: sanitizeUser(updated) });
});

app.delete('/api/admin/users/:id', requireSuperadmin, (req, res) => {
  const { id } = req.params;
  const target = authStore.users.find((u) => u.id === id);
  if (!target) {
    res.status(404).json({ error: 'Akun tidak ditemukan.' });
    return;
  }
  if (target.id === 'usr-superadmin' || target.role === 'superadmin') {
    res.status(400).json({ error: 'Akun Superadmin utama tidak dapat dihapus.' });
    return;
  }

  authStore.users = authStore.users.filter((u) => u.id !== id);
  saveAuthStore(authStore);
  res.json({ ok: true, userId: id });
});

function sanitizeHotlineInput(raw: string | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^0-9+\-\s()]/g, '').trim().slice(0, 30);
}

function sanitizeHotlineLabel(raw: string | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 70);
}

function sanitizeSocialUrl(raw: string | undefined): { valid: boolean; value: string } {
  if (typeof raw !== 'string') return { valid: true, value: '' };
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: '' };
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      !parsed.hostname.includes('.')
    ) {
      return { valid: false, value: '' };
    }
    return { valid: true, value: parsed.toString().slice(0, 300) };
  } catch {
    return { valid: false, value: '' };
  }
}

const handleUpdateSiteSettings: express.RequestHandler = (req, res) => {
  const body = (req.body || {}) as Partial<SiteSettings> & { syncHeroEyebrow?: boolean };
  const webTitle = (body.webTitle ?? state.siteSettings.webTitle).trim();
  const regionIdentity = (body.regionIdentity ?? state.siteSettings.regionIdentity).trim();
  const regionCode = (body.regionCode ?? state.siteSettings.regionCode).trim();
  const locationName = (body.locationName ?? state.siteSettings.locationName).trim();
  const hotlineNumber =
    body.hotlineNumber !== undefined
      ? sanitizeHotlineInput(body.hotlineNumber)
      : state.siteSettings.hotlineNumber ?? '085536362553';
  const hotlineLabel =
    body.hotlineLabel !== undefined
      ? sanitizeHotlineLabel(body.hotlineLabel)
      : state.siteSettings.hotlineLabel ?? 'Satgas Anti Bullying dan Kekerasan';

  const igParsed =
    body.instagramUrl !== undefined
      ? sanitizeSocialUrl(body.instagramUrl)
      : { valid: true, value: state.siteSettings.instagramUrl ?? '' };
  const ttParsed =
    body.tiktokUrl !== undefined
      ? sanitizeSocialUrl(body.tiktokUrl)
      : { valid: true, value: state.siteSettings.tiktokUrl ?? '' };
  const ytParsed =
    body.youtubeUrl !== undefined
      ? sanitizeSocialUrl(body.youtubeUrl)
      : { valid: true, value: state.siteSettings.youtubeUrl ?? '' };

  if (!webTitle || !regionIdentity) {
    res.status(400).json({ error: 'Judul web dan tulisan identitas wilayah wajib diisi.' });
    return;
  }
  if (!hotlineLabel) {
    res.status(400).json({ error: 'Tulisan / nama layanan Satgas wajib diisi.' });
    return;
  }
  if (!igParsed.valid || !ttParsed.valid || !ytParsed.valid) {
    res.status(400).json({
      error: 'Link Instagram, TikTok, dan YouTube harus berupa URL yang valid (https://...).',
    });
    return;
  }

  const nextSettings: SiteSettings = {
    webTitle: webTitle.slice(0, 60),
    regionIdentity: regionIdentity.slice(0, 100),
    regionCode: (regionCode || 'RT 01 / RW 05').slice(0, 40),
    locationName: (locationName || 'Balai Warga Kelurahan Dinoyo').slice(0, 90),
    hotlineNumber,
    hotlineLabel,
    instagramUrl: igParsed.value,
    tiktokUrl: ttParsed.value,
    youtubeUrl: ytParsed.value,
  };

  state.siteSettings = nextSettings;

  let updatedHero: HeroConfig | undefined;
  if (body.syncHeroEyebrow !== false) {
    state.hero = {
      ...state.hero,
      eyebrow: nextSettings.regionIdentity.slice(0, 80),
    };
    updatedHero = state.hero;
  }

  saveState(state);

  broadcastEvent({
    type: 'site:updated',
    payload: {
      siteSettings: nextSettings,
      hero: updatedHero,
    },
  });

  res.json({ siteSettings: nextSettings, hero: state.hero });
};

app.patch('/api/site-settings', requireSuperadmin, handleUpdateSiteSettings);
app.put('/api/site-settings', requireSuperadmin, handleUpdateSiteSettings);

app.patch('/api/site-settings/social', requirePengurusPermission('edit_hero'), (req, res) => {
  const body = (req.body || {}) as Partial<{
    instagramUrl: string;
    tiktokUrl: string;
    youtubeUrl: string;
  }>;

  const igParsed =
    body.instagramUrl !== undefined
      ? sanitizeSocialUrl(body.instagramUrl)
      : { valid: true, value: state.siteSettings.instagramUrl ?? '' };
  const ttParsed =
    body.tiktokUrl !== undefined
      ? sanitizeSocialUrl(body.tiktokUrl)
      : { valid: true, value: state.siteSettings.tiktokUrl ?? '' };
  const ytParsed =
    body.youtubeUrl !== undefined
      ? sanitizeSocialUrl(body.youtubeUrl)
      : { valid: true, value: state.siteSettings.youtubeUrl ?? '' };

  if (!igParsed.valid || !ttParsed.valid || !ytParsed.valid) {
    res.status(400).json({
      error: 'Link Instagram, TikTok, dan YouTube harus berupa URL yang valid (https://...).',
    });
    return;
  }

  const nextSettings: SiteSettings = {
    ...state.siteSettings,
    instagramUrl: igParsed.value,
    tiktokUrl: ttParsed.value,
    youtubeUrl: ytParsed.value,
  };
  state.siteSettings = nextSettings;
  saveState(state);

  broadcastEvent({
    type: 'site:updated',
    payload: {
      siteSettings: nextSettings,
    },
  });

  res.json({ siteSettings: nextSettings });
});

app.patch('/api/site-settings/hotline', requirePengurusPermission('alert_prioritas'), (req, res) => {
  const body = (req.body || {}) as Partial<{ hotlineNumber: string; hotlineLabel: string }>;
  const hotlineNumber = sanitizeHotlineInput(body.hotlineNumber);
  if (!hotlineNumber || hotlineNumber.replace(/\D/g, '').length < 6) {
    res.status(400).json({ error: 'Nomor hotline harus berisi minimal 6 digit angka yang valid.' });
    return;
  }

  const hotlineLabel =
    body.hotlineLabel !== undefined
      ? sanitizeHotlineLabel(body.hotlineLabel)
      : state.siteSettings.hotlineLabel ?? 'Satgas Anti Bullying dan Kekerasan';
  if (!hotlineLabel) {
    res.status(400).json({ error: 'Tulisan / nama layanan Satgas wajib diisi.' });
    return;
  }

  const nextSettings: SiteSettings = {
    ...state.siteSettings,
    hotlineNumber,
    hotlineLabel,
  };
  state.siteSettings = nextSettings;
  saveState(state);

  broadcastEvent({
    type: 'site:updated',
    payload: {
      siteSettings: nextSettings,
    },
  });

  res.json({ siteSettings: nextSettings });
});

app.patch('/api/hero', requirePengurusPermission('edit_hero'), (req, res) => {
  const body = req.body as Partial<HeroConfig>;
  const title = (body.title ?? state.hero.title).trim();
  const eyebrow = (body.eyebrow ?? state.hero.eyebrow).trim();
  const subtitle = (body.subtitle ?? state.hero.subtitle).trim();
  const hasImageUpdate = body.imageUrl !== undefined;
  const trimmedImageInput = hasImageUpdate ? (body.imageUrl || '').trim() : '';
  const sanitizedImage = hasImageUpdate
    ? trimmedImageInput
      ? sanitizeImageInput(trimmedImageInput)
      : ''
    : state.hero.imageUrl;
  const primaryCtaLabel = (body.primaryCtaLabel ?? state.hero.primaryCtaLabel).trim();
  const secondaryCtaLabel = (body.secondaryCtaLabel ?? state.hero.secondaryCtaLabel).trim();

  if (!title || !subtitle) {
    res.status(400).json({ error: 'Judul dan deskripsi singkat hero wajib diisi.' });
    return;
  }
  if (hasImageUpdate && trimmedImageInput && !sanitizedImage) {
    res.status(400).json({
      error: 'Format atau ukuran gambar hero tidak valid (maksimal ~450 KB setelah kompresi).',
    });
    return;
  }

  const hero: HeroConfig = {
    eyebrow: (eyebrow || 'RT 01 / RW 05 · Kelurahan Dinoyo').slice(0, 80),
    title: title.slice(0, 90),
    subtitle: subtitle.slice(0, 200),
    imageUrl: sanitizedImage ?? '',
    primaryCtaLabel: (primaryCtaLabel || 'Ajukan Usulan').slice(0, 32),
    secondaryCtaLabel: (secondaryCtaLabel || 'Kas Divisi').slice(0, 32),
  };

  state.hero = hero;
  saveState(state);

  broadcastEvent({
    type: 'hero:updated',
    payload: { hero },
  });

  res.json({ hero });
});

app.put('/api/officials/reorder', requirePengurusPermission('edit_pengurus'), (req, res) => {
  const body = (req.body || {}) as Partial<{
    sortMode: OfficialsSortMode;
    orderedIds: string[];
  }>;

  const targetMode: OfficialsSortMode =
    body.sortMode === 'manual' ? 'manual' : body.sortMode === 'auto' ? 'auto' : state.officialsSortMode || 'auto';

  let nextOfficials = [...state.officials];
  if (targetMode === 'auto') {
    nextOfficials = sortOfficialsByHierarchy(nextOfficials);
  } else if (Array.isArray(body.orderedIds) && body.orderedIds.length > 0) {
    const byId = new Map(nextOfficials.map((o) => [o.id, o]));
    const reordered: RtOfficial[] = [];
    for (const id of body.orderedIds) {
      const found = byId.get(id);
      if (found) {
        reordered.push(found);
        byId.delete(id);
      }
    }
    for (const leftover of byId.values()) {
      reordered.push(leftover);
    }
    nextOfficials = reordered;
  }

  state.officialsSortMode = targetMode;
  state.officials = nextOfficials;
  saveState(state);

  broadcastEvent({
    type: 'officials:reordered',
    payload: { officials: nextOfficials, sortMode: targetMode },
  });

  res.json({ officials: nextOfficials, sortMode: targetMode });
});

app.post('/api/officials', requirePengurusPermission('edit_pengurus'), (req, res) => {
  const body = req.body as Partial<RtOfficial>;
  const name = (body.name || '').trim();
  const position = (body.position || '').trim();
  const block = (body.block || '').trim();
  const schedule = (body.schedule || '').trim();
  const rawPhoto = (body.photoUrl || '').trim();
  const photoUrl = rawPhoto ? sanitizeImageInput(rawPhoto) : undefined;

  if (!name || !position) {
    res.status(400).json({ error: 'Nama pengurus dan jabatan wajib diisi.' });
    return;
  }
  if (rawPhoto && !photoUrl) {
    res.status(400).json({ error: 'Format atau ukuran foto pengurus tidak valid.' });
    return;
  }

  const official: RtOfficial = {
    id: `off-${Date.now()}`,
    name: name.slice(0, 80),
    position: position.slice(0, 60),
    roleGroup: body.roleGroup === 'koordinator' ? 'koordinator' : 'inti',
    block: (block || 'RT 01 / RW 05 · Dinoyo').slice(0, 60),
    schedule: (schedule || 'Layanan Warga').slice(0, 90),
    photoUrl,
  };

  const sortMode: OfficialsSortMode = state.officialsSortMode || 'auto';
  const appended = [...state.officials, official];
  state.officials = sortMode === 'auto' ? sortOfficialsByHierarchy(appended) : appended;
  saveState(state);

  broadcastEvent({
    type: 'official:created',
    payload: { official },
  });
  if (sortMode === 'auto') {
    broadcastEvent({
      type: 'officials:reordered',
      payload: { officials: state.officials, sortMode: 'auto' },
    });
  }

  res.status(201).json({ official, officials: state.officials });
});

app.patch('/api/officials/:id', requirePengurusPermission('edit_pengurus'), (req, res) => {
  const { id } = req.params;
  const idx = state.officials.findIndex((o) => o.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Data pengurus tidak ditemukan.' });
    return;
  }

  const existing = state.officials[idx];
  const body = req.body as Partial<RtOfficial>;
  const name = (body.name ?? existing.name).trim();
  const position = (body.position ?? existing.position).trim();

  if (!name || !position) {
    res.status(400).json({ error: 'Nama pengurus dan jabatan wajib diisi.' });
    return;
  }

  const rawPhoto = body.photoUrl !== undefined ? body.photoUrl.trim() : undefined;
  const sanitizedPhoto =
    rawPhoto !== undefined ? (rawPhoto ? sanitizeImageInput(rawPhoto) : undefined) : existing.photoUrl;
  if (rawPhoto && !sanitizedPhoto) {
    res.status(400).json({ error: 'Format atau ukuran foto pengurus tidak valid.' });
    return;
  }

  const updated: RtOfficial = {
    ...existing,
    name: name.slice(0, 80),
    position: position.slice(0, 60),
    roleGroup:
      body.roleGroup === 'koordinator'
        ? 'koordinator'
        : body.roleGroup === 'inti'
          ? 'inti'
          : existing.roleGroup,
    block: ((body.block ?? existing.block) || 'RT 01 / RW 05 · Dinoyo').trim().slice(0, 60),
    schedule: ((body.schedule ?? existing.schedule) || 'Layanan Warga').trim().slice(0, 90),
    photoUrl: sanitizedPhoto,
  };

  const sortMode: OfficialsSortMode = state.officialsSortMode || 'auto';
  const mapped = state.officials.map((o) => (o.id === id ? updated : o));
  state.officials = sortMode === 'auto' ? sortOfficialsByHierarchy(mapped) : mapped;
  saveState(state);

  broadcastEvent({
    type: 'official:updated',
    payload: { official: updated },
  });
  if (sortMode === 'auto') {
    broadcastEvent({
      type: 'officials:reordered',
      payload: { officials: state.officials, sortMode: 'auto' },
    });
  }

  res.json({ official: updated, officials: state.officials });
});

app.delete('/api/officials/:id', requirePengurusPermission('edit_pengurus'), (req, res) => {
  const { id } = req.params;
  const exists = state.officials.some((o) => o.id === id);
  if (!exists) {
    res.status(404).json({ error: 'Data pengurus tidak ditemukan.' });
    return;
  }
  if (state.officials.length <= 1) {
    res.status(400).json({ error: 'Minimal harus ada 1 pengurus aktif.' });
    return;
  }

  state.officials = state.officials.filter((o) => o.id !== id);
  saveState(state);

  broadcastEvent({
    type: 'official:deleted',
    payload: { officialId: id },
  });

  res.json({ ok: true, officialId: id });
});

const VALID_PKK_GROUPS = new Set<PkkGroup>([
  'inti',
  'sie',
  'anggota',
  'pokja1',
  'pokja2',
  'pokja3',
  'pokja4',
]);

const LEGACY_POKJA_SIE_NAMES: Record<string, string> = {
  pokja1: 'Sie. I',
  pokja2: 'Sie. II',
  pokja3: 'Sie. III',
  pokja4: 'Sie. IV',
};

function normalizePkkGroupAndSie(
  rawGroup: unknown,
  rawSieName: unknown,
  fallbackGroup: PkkGroup = 'anggota',
  fallbackSieName?: string
): { group: 'inti' | 'sie' | 'anggota'; sieName?: string } {
  const inputGroup = VALID_PKK_GROUPS.has(rawGroup as PkkGroup)
    ? (rawGroup as PkkGroup)
    : fallbackGroup;

  if (inputGroup in LEGACY_POKJA_SIE_NAMES) {
    const cleaned =
      typeof rawSieName === 'string' && rawSieName.trim()
        ? rawSieName.trim().slice(0, 60)
        : LEGACY_POKJA_SIE_NAMES[inputGroup];
    return { group: 'sie', sieName: cleaned };
  }

  if (inputGroup === 'sie') {
    const cleaned =
      typeof rawSieName === 'string'
        ? rawSieName.trim().slice(0, 60)
        : (fallbackSieName || '').trim().slice(0, 60);
    return { group: 'sie', sieName: cleaned || undefined };
  }

  return {
    group: inputGroup === 'inti' ? 'inti' : 'anggota',
    sieName: undefined,
  };
}

app.put('/api/pkk/reorder', requirePengurusPermission('kelola_pkk'), (req, res) => {
  const body = (req.body || {}) as Partial<{ orderedIds: string[] }>;
  const current = Array.isArray(state.pkkMembers) ? state.pkkMembers : [];
  let nextList = [...current];
  if (Array.isArray(body.orderedIds) && body.orderedIds.length > 0) {
    const byId = new Map(current.map((m) => [m.id, m]));
    const reordered: PkkMember[] = [];
    for (const id of body.orderedIds) {
      const found = byId.get(id);
      if (found) {
        reordered.push(found);
        byId.delete(id);
      }
    }
    for (const leftover of byId.values()) {
      reordered.push(leftover);
    }
    nextList = reordered;
  }

  state.pkkMembers = nextList;
  saveState(state);

  broadcastEvent({
    type: 'pkk:reordered',
    payload: { pkkMembers: nextList },
  });

  res.json({ pkkMembers: nextList });
});

app.post('/api/pkk', requirePengurusPermission('kelola_pkk'), (req, res) => {
  const body = (req.body || {}) as Partial<PkkMember>;
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const position = typeof body.position === 'string' ? body.position.trim() : '';
  const { group, sieName } = normalizePkkGroupAndSie(body.group, body.sieName, 'anggota');
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  const rawPhoto = typeof body.photoUrl === 'string' ? body.photoUrl.trim() : '';
  const photoUrl = rawPhoto ? sanitizeImageInput(rawPhoto) : undefined;

  if (!name || !position) {
    res.status(400).json({ error: 'Nama lengkap dan jabatan pengurus PKK wajib diisi.' });
    return;
  }
  if (group === 'sie' && !sieName) {
    res.status(400).json({ error: 'Nama Sie. wajib diisi untuk kelompok Sie. PKK.' });
    return;
  }
  if (rawPhoto && !photoUrl) {
    res.status(400).json({ error: 'Format atau ukuran foto pengurus PKK tidak valid.' });
    return;
  }

  const member: PkkMember = {
    id: `pkk-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    name: name.slice(0, 80),
    position: position.slice(0, 60),
    group,
    sieName,
    note: note ? note.slice(0, 100) : undefined,
    photoUrl,
  };

  const current = Array.isArray(state.pkkMembers) ? state.pkkMembers : [];
  state.pkkMembers = [...current, member];
  saveState(state);

  broadcastEvent({
    type: 'pkk:created',
    payload: { member, pkkMembers: state.pkkMembers },
  });

  res.status(201).json({ member, pkkMembers: state.pkkMembers });
});

app.patch('/api/pkk/:id', requirePengurusPermission('kelola_pkk'), (req, res) => {
  const { id } = req.params;
  const current = Array.isArray(state.pkkMembers) ? state.pkkMembers : [];
  const idx = current.findIndex((m) => m.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Data pengurus PKK tidak ditemukan.' });
    return;
  }

  const existing = current[idx];
  const body = (req.body || {}) as Partial<PkkMember>;
  const name = typeof body.name === 'string' ? body.name.trim() : existing.name;
  const position = typeof body.position === 'string' ? body.position.trim() : existing.position;
  const { group, sieName } = normalizePkkGroupAndSie(
    body.group,
    body.sieName,
    existing.group,
    existing.sieName
  );

  if (!name || !position) {
    res.status(400).json({ error: 'Nama lengkap dan jabatan pengurus PKK wajib diisi.' });
    return;
  }
  if (group === 'sie' && !sieName) {
    res.status(400).json({ error: 'Nama Sie. wajib diisi untuk kelompok Sie. PKK.' });
    return;
  }

  const rawPhoto =
    body.photoUrl !== undefined
      ? typeof body.photoUrl === 'string'
        ? body.photoUrl.trim()
        : ''
      : undefined;
  const sanitizedPhoto =
    rawPhoto !== undefined
      ? rawPhoto
        ? sanitizeImageInput(rawPhoto)
        : undefined
      : existing.photoUrl;
  if (rawPhoto && !sanitizedPhoto) {
    res.status(400).json({ error: 'Format atau ukuran foto pengurus PKK tidak valid.' });
    return;
  }

  const nextNote =
    body.note !== undefined
      ? typeof body.note === 'string'
        ? body.note.trim().slice(0, 100) || undefined
        : undefined
      : existing.note;

  const updated: PkkMember = {
    ...existing,
    name: name.slice(0, 80),
    position: position.slice(0, 60),
    group,
    sieName,
    note: nextNote,
    photoUrl: sanitizedPhoto,
  };

  state.pkkMembers = current.map((m) => (m.id === id ? updated : m));
  saveState(state);

  broadcastEvent({
    type: 'pkk:updated',
    payload: { member: updated, pkkMembers: state.pkkMembers },
  });

  res.json({ member: updated, pkkMembers: state.pkkMembers });
});

app.delete('/api/pkk/:id', requirePengurusPermission('kelola_pkk'), (req, res) => {
  const { id } = req.params;
  const current = Array.isArray(state.pkkMembers) ? state.pkkMembers : [];
  if (!current.some((m) => m.id === id)) {
    res.status(404).json({ error: 'Data pengurus PKK tidak ditemukan.' });
    return;
  }

  state.pkkMembers = current.filter((m) => m.id !== id);
  saveState(state);

  broadcastEvent({
    type: 'pkk:deleted',
    payload: { memberId: id },
  });

  res.json({ ok: true, memberId: id });
});

app.post('/api/proposals', async (req, res) => {
  const body = req.body as Partial<{
    title: string;
    divisionId: DivisionId;
    residentName: string;
    houseBlock: string;
    urgency: ProposalUrgency;
    estimatedBudget: number;
    description: string;
  }>;

  const title = (body.title || '').trim();
  const residentName = (body.residentName || '').trim();
  const houseBlock = (body.houseBlock || '').trim();
  const description = (body.description || '').trim();
  const divisionId = body.divisionId;
  const urgency: ProposalUrgency =
    body.urgency === 'Mendesak' || body.urgency === 'Prioritas'
      ? body.urgency
      : 'Normal';
  const estimatedBudget =
    typeof body.estimatedBudget === 'number' && Number.isFinite(body.estimatedBudget)
      ? Math.max(0, Math.round(body.estimatedBudget))
      : 0;

  if (!title || !residentName || !houseBlock || !description || !isValidDivision(divisionId)) {
    res.status(400).json({ error: 'Mohon lengkapi judul, nama warga, blok rumah, divisi, dan deskripsi usulan.' });
    return;
  }

  const now = new Date().toISOString();
  const nextNumber = state.proposals.length + 13;
  const code = `USL-2026-${String(nextNumber).padStart(3, '0')}`;
  const proposalId = `prop-${Date.now()}`;

  const proposal: ProposalItem = {
    id: proposalId,
    code,
    title: title.slice(0, 140),
    divisionId,
    residentName: residentName.slice(0, 80),
    houseBlock: houseBlock.slice(0, 30),
    urgency,
    estimatedBudget,
    description: description.slice(0, 1000),
    status: 'Diajukan',
    createdAt: now,
    updatedAt: now,
    supportersCount: 1,
    history: [
      {
        id: `hist-${Date.now()}`,
        status: 'Diajukan',
        timestamp: now,
        updatedBy: `${residentName} (${houseBlock})`,
        note: 'Usulan baru diajukan oleh warga melalui Portal RT.',
      },
    ],
  };

  const notification: NotificationItem = {
    id: `notif-${Date.now()}`,
    type: 'proposal_new',
    title: `Usulan Baru ${code} Diajukan`,
    message: `${residentName} (${houseBlock}) mengajukan "${proposal.title}".`,
    proposalId: proposal.id,
    status: 'Diajukan',
    timestamp: now,
    read: false,
  };

  state.proposals = [proposal, ...state.proposals];
  state.notifications = [notification, ...state.notifications].slice(0, 60);
  saveState(state);

  broadcastEvent({
    type: 'proposal:created',
    payload: { proposal, notification },
  });

  await sendFcmPushForNotification(notification, req).catch((err) =>
    console.error('FCM push failed (proposal:created):', err)
  );

  res.status(201).json({ proposal, notification });
});

app.patch('/api/proposals/:id/status', requirePengurusPermission('kelola_usulan'), async (req, res) => {
  const { id } = req.params;
  const body = req.body as Partial<{
    status: ProposalStatus;
    note: string;
    updatedBy: string;
  }>;

  if (!body.status || !VALID_STATUSES.includes(body.status)) {
    res.status(400).json({ error: 'Status usulan tidak valid.' });
    return;
  }

  const idx = state.proposals.findIndex((p) => p.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Usulan tidak ditemukan.' });
    return;
  }

  const existing = state.proposals[idx];
  const now = new Date().toISOString();
  const updatedBy = (
    body.updatedBy || `Pengurus ${state.siteSettings.regionCode || 'RT 01 / RW 05'}`
  )
    .trim()
    .slice(0, 80);
  const note =
    (body.note || '').trim().slice(0, 400) ||
    `Status diperbarui menjadi ${body.status}.`;

  const updated: ProposalItem = {
    ...existing,
    status: body.status,
    updatedAt: now,
    history: [
      ...existing.history,
      {
        id: `hist-${Date.now()}`,
        status: body.status,
        timestamp: now,
        updatedBy,
        note,
      },
    ],
  };

  state.proposals[idx] = updated;

  const notification: NotificationItem = {
    id: `notif-${Date.now()}`,
    type: 'proposal_status',
    title: `Status ${updated.code}: ${body.status}`,
    message: `"${updated.title}" diperbarui menjadi ${body.status} — ${note}`,
    proposalId: updated.id,
    status: body.status,
    timestamp: now,
    read: false,
  };

  state.notifications = [notification, ...state.notifications].slice(0, 60);
  saveState(state);

  broadcastEvent({
    type: 'proposal:updated',
    payload: { proposal: updated, notification },
  });

  await sendFcmPushForNotification(notification, req).catch((err) =>
    console.error('FCM push failed (proposal:updated):', err)
  );

  res.json({ proposal: updated, notification });
});

app.patch('/api/proposals/:id', requirePengurusPermission('kelola_usulan'), (req, res) => {
  const { id } = req.params;
  const idx = state.proposals.findIndex((p) => p.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Usulan tidak ditemukan.' });
    return;
  }

  const existing = state.proposals[idx];
  const body = (req.body || {}) as Partial<{
    title: string;
    divisionId: DivisionId;
    residentName: string;
    houseBlock: string;
    urgency: ProposalUrgency;
    estimatedBudget: number;
    description: string;
  }>;

  const title = (body.title ?? existing.title).trim();
  const residentName = (body.residentName ?? existing.residentName).trim();
  const houseBlock = (body.houseBlock ?? existing.houseBlock).trim();
  const description = (body.description ?? existing.description).trim();
  const divisionId = body.divisionId ?? existing.divisionId;

  if (!title || !residentName || !houseBlock || !description || !isValidDivision(divisionId)) {
    res.status(400).json({ error: 'Data usulan tidak lengkap atau divisi tidak valid.' });
    return;
  }

  const urgency: ProposalUrgency =
    body.urgency === 'Mendesak' || body.urgency === 'Prioritas' || body.urgency === 'Normal'
      ? body.urgency
      : existing.urgency;
  const estimatedBudget =
    typeof body.estimatedBudget === 'number' && Number.isFinite(body.estimatedBudget)
      ? Math.max(0, Math.round(body.estimatedBudget))
      : existing.estimatedBudget;

  const updated: ProposalItem = {
    ...existing,
    title: title.slice(0, 140),
    divisionId,
    residentName: residentName.slice(0, 80),
    houseBlock: houseBlock.slice(0, 30),
    urgency,
    estimatedBudget,
    description: description.slice(0, 1000),
    updatedAt: new Date().toISOString(),
  };

  state.proposals[idx] = updated;
  saveState(state);

  broadcastEvent({
    type: 'proposal:updated',
    payload: { proposal: updated },
  });

  res.json({ proposal: updated });
});

app.delete('/api/proposals/:id', requirePengurusPermission('kelola_usulan'), (req, res) => {
  const { id } = req.params;
  const exists = state.proposals.some((p) => p.id === id);
  if (!exists) {
    res.status(404).json({ error: 'Usulan tidak ditemukan.' });
    return;
  }

  state.proposals = state.proposals.filter((p) => p.id !== id);
  saveState(state);

  broadcastEvent({
    type: 'proposal:deleted',
    payload: { proposalId: id },
  });

  res.json({ ok: true, proposalId: id });
});

app.post('/api/proposals/:id/support', (req, res) => {
  const { id } = req.params;
  const idx = state.proposals.findIndex((p) => p.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Usulan tidak ditemukan.' });
    return;
  }

  const updated: ProposalItem = {
    ...state.proposals[idx],
    supportersCount: state.proposals[idx].supportersCount + 1,
  };
  state.proposals[idx] = updated;
  saveState(state);

  broadcastEvent({
    type: 'proposal:updated',
    payload: { proposal: updated },
  });

  res.json({ proposal: updated });
});

app.post('/api/treasury', requirePengurusPermission('input_kas'), async (req, res) => {
  const body = req.body as Partial<{
    divisionId: DivisionId;
    date: string;
    description: string;
    type: 'pemasukan' | 'pengeluaran';
    amount: number;
    recordedBy: string;
  }>;

  const divisionId = body.divisionId;
  const description = (body.description || '').trim();
  const type = body.type === 'pemasukan' || body.type === 'pengeluaran' ? body.type : null;
  const amount = typeof body.amount === 'number' && Number.isFinite(body.amount) ? Math.round(body.amount) : 0;

  if (!isValidDivision(divisionId) || !description || !type || amount <= 0) {
    res.status(400).json({ error: 'Data transaksi kas tidak lengkap atau nominal harus lebih dari 0.' });
    return;
  }

  const now = new Date().toISOString();
  const division = state.divisions.find((d) => d.id === divisionId);
  const prefix = (division?.shortName || divisionId)
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 3)
    .toUpperCase() || 'KAS';

  const transaction: TreasuryTransaction = {
    id: `trx-${Date.now()}`,
    divisionId,
    date: body.date || now.slice(0, 10),
    description: description.slice(0, 160),
    type,
    amount,
    recordedBy: (body.recordedBy || 'Bendahara RT').trim().slice(0, 60),
    referenceCode: `KAS-${prefix}-${String(state.treasury.length + 1101)}`,
  };

  const formattedAmt = new Intl.NumberFormat('id-ID').format(amount);

  const notification: NotificationItem = {
    id: `notif-${Date.now()}`,
    type: 'treasury_new',
    title: `Catatan Kas ${division?.shortName || divisionId}`,
    message: `${type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran'} Rp ${formattedAmt}: ${transaction.description}`,
    timestamp: now,
    read: false,
  };

  state.treasury = [transaction, ...state.treasury];
  state.notifications = [notification, ...state.notifications].slice(0, 60);
  saveState(state);

  broadcastEvent({
    type: 'treasury:created',
    payload: { transaction, notification },
  });

  await sendFcmPushForNotification(notification, req).catch((err) =>
    console.error('FCM push failed (treasury:created):', err)
  );

  res.status(201).json({ transaction, notification });
});

app.patch('/api/treasury/:id', requirePengurusPermission('input_kas'), (req, res) => {
  const { id } = req.params;
  const idx = state.treasury.findIndex((t) => t.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Transaksi kas tidak ditemukan.' });
    return;
  }

  const existing = state.treasury[idx];
  const body = (req.body || {}) as Partial<{
    divisionId: DivisionId;
    date: string;
    description: string;
    type: 'pemasukan' | 'pengeluaran';
    amount: number;
    recordedBy: string;
  }>;

  const divisionId = body.divisionId ?? existing.divisionId;
  const description = (body.description ?? existing.description).trim();
  const type =
    body.type === 'pemasukan' || body.type === 'pengeluaran' ? body.type : existing.type;
  const amount =
    typeof body.amount === 'number' && Number.isFinite(body.amount)
      ? Math.round(body.amount)
      : existing.amount;

  if (!isValidDivision(divisionId) || !description || amount <= 0) {
    res.status(400).json({ error: 'Data transaksi kas tidak valid atau nominal harus lebih dari 0.' });
    return;
  }

  const updated: TreasuryTransaction = {
    ...existing,
    divisionId,
    date: (body.date ?? existing.date).trim() || existing.date,
    description: description.slice(0, 160),
    type,
    amount,
    recordedBy: ((body.recordedBy ?? existing.recordedBy) || 'Bendahara RT').trim().slice(0, 60),
  };

  state.treasury[idx] = updated;
  saveState(state);

  broadcastEvent({
    type: 'treasury:updated',
    payload: { transaction: updated },
  });

  res.json({ transaction: updated });
});

app.delete('/api/treasury/:id', requirePengurusPermission('input_kas'), (req, res) => {
  const { id } = req.params;
  const target = state.treasury.find((t) => t.id === id);
  if (!target) {
    res.status(404).json({ error: 'Transaksi kas tidak ditemukan.' });
    return;
  }

  if (target.reportId) {
    const currentReports = state.divisionReports || [];
    const parentReport = currentReports.find((r) => r.id === target.reportId);
    if (parentReport) {
      let removedReport = false;
      const updatedIncomes = parentReport.incomes.filter(
        (line, idx) => `${parentReport.id}-in-${line.id || idx + 1}` !== id
      );
      const updatedExpenses = parentReport.expenses.filter(
        (line, idx) => `${parentReport.id}-out-${line.id || idx + 1}` !== id
      );

      let nextReports: DivisionCashReport[];
      if (
        updatedIncomes.length === 0 &&
        updatedExpenses.length === 0 &&
        !parentReport.openingBalanceOverride &&
        !parentReport.notes
      ) {
        removedReport = true;
        nextReports = currentReports.filter((r) => r.id !== parentReport.id);
      } else {
        const updatedReport: DivisionCashReport = {
          ...parentReport,
          incomes: updatedIncomes,
          expenses: updatedExpenses,
          updatedAt: new Date().toISOString(),
        };
        nextReports = currentReports.map((r) =>
          r.id === parentReport.id ? updatedReport : r
        );
      }

      const recalculated = recalculateReportsAndSyncTreasury(
        nextReports,
        state.treasury,
        state.divisions
      );
      state.divisionReports = recalculated.reports;
      state.treasury = recalculated.treasury;
      saveState(state);

      if (removedReport) {
        broadcastEvent({
          type: 'kas-report:deleted',
          payload: {
            reportId: parentReport.id,
            reports: recalculated.reports,
            treasury: recalculated.treasury,
          },
        });
      } else {
        const savedReport =
          recalculated.reports.find((r) => r.id === parentReport.id) || parentReport;
        broadcastEvent({
          type: 'kas-report:updated',
          payload: {
            report: savedReport,
            reports: recalculated.reports,
            treasury: recalculated.treasury,
          },
        });
      }

      res.json({
        ok: true,
        transactionId: id,
        reports: recalculated.reports,
        treasury: recalculated.treasury,
      });
      return;
    }
  }

  state.treasury = state.treasury.filter((t) => t.id !== id);
  saveState(state);

  broadcastEvent({
    type: 'treasury:deleted',
    payload: { transactionId: id },
  });

  res.json({ ok: true, transactionId: id });
});

function sanitizeCashLines(raw: unknown, prefix: string): CashEntryLine[] {
  if (!Array.isArray(raw)) return [];
  const lines: CashEntryLine[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Partial<CashEntryLine>;
    const amount =
      typeof obj.amount === 'number' && Number.isFinite(obj.amount)
        ? Math.max(0, Math.round(obj.amount))
        : 0;
    const description = typeof obj.description === 'string' ? obj.description.trim() : '';
    if (amount <= 0) return;
    lines.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 60)
          : `${prefix}-${Date.now()}-${idx + 1}`,
      amount,
      description: (description || (prefix === 'in' ? 'Pemasukan kas divisi' : 'Pengeluaran kas divisi')).slice(0, 160),
    });
  });
  return lines;
}

app.post('/api/kas-reports', requirePengurusPermission('input_kas'), async (req: AuthedRequest, res) => {
  const body = (req.body || {}) as Partial<{
    divisionId: DivisionId;
    date: string;
    openingBalance: number;
    openingBalanceOverride: boolean;
    incomes: CashEntryLine[];
    expenses: CashEntryLine[];
    notes: string;
    recordedBy: string;
  }>;

  const divisionId = body.divisionId;
  const date = (body.date || new Date().toISOString().slice(0, 10)).trim();
  const monthKey = date.slice(0, 7);
  if (!isValidDivision(divisionId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Divisi atau tanggal laporan kas tidak valid.' });
    return;
  }

  const incomes = sanitizeCashLines(body.incomes, 'in');
  const expenses = sanitizeCashLines(body.expenses, 'out');
  const notes = (body.notes || '').trim().slice(0, 400);
  const openingBalanceOverride = Boolean(body.openingBalanceOverride);
  const openingBalanceInput =
    typeof body.openingBalance === 'number' && Number.isFinite(body.openingBalance)
      ? Math.round(body.openingBalance)
      : 0;

  if (incomes.length === 0 && expenses.length === 0 && !openingBalanceOverride && !notes) {
    res.status(400).json({
      error: 'Isi minimal satu item pemasukan, pengeluaran, ubah saldo awal, atau catatan laporan.',
    });
    return;
  }

  const division = state.divisions.find((d) => d.id === divisionId);
  const prefix =
    (division?.shortName || divisionId)
      .replace(/[^a-zA-Z]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'KAS';

  const now = new Date().toISOString();
  const newReport: DivisionCashReport = {
    id: `rep-${Date.now()}`,
    divisionId,
    monthKey,
    date,
    openingBalance: openingBalanceInput,
    openingBalanceOverride,
    incomes,
    expenses,
    closingBalance: 0,
    notes,
    recordedBy: (
      body.recordedBy ||
      req.authUser?.displayName ||
      'Bendahara RT'
    )
      .trim()
      .slice(0, 60),
    referenceCode: `LAP-${prefix}-${monthKey.replace('-', '')}-${String(
      (state.divisionReports?.length || 0) + 1
    ).padStart(2, '0')}`,
    updatedAt: now,
  };

  const recalculated = recalculateReportsAndSyncTreasury(
    [newReport, ...(state.divisionReports || [])],
    state.treasury,
    state.divisions
  );
  state.divisionReports = recalculated.reports;
  state.treasury = recalculated.treasury;

  const savedReport =
    recalculated.reports.find((r) => r.id === newReport.id) || newReport;
  const totalIn = savedReport.incomes.reduce((s, x) => s + x.amount, 0);
  const totalOut = savedReport.expenses.reduce((s, x) => s + x.amount, 0);
  const fmt = (n: number) => `Rp ${new Intl.NumberFormat('id-ID').format(Math.round(n))}`;

  const notification: NotificationItem = {
    id: `notif-${Date.now()}`,
    type: 'treasury_new',
    title: `Laporan Kas ${division?.shortName || divisionId}`,
    message: `Saldo awal ${fmt(savedReport.openingBalance)} · Masuk +${fmt(totalIn)} · Keluar -${fmt(totalOut)} · Saldo akhir ${fmt(savedReport.closingBalance)}`,
    timestamp: now,
    read: false,
  };

  state.notifications = [notification, ...state.notifications].slice(0, 60);
  saveState(state);

  broadcastEvent({
    type: 'kas-report:created',
    payload: {
      report: savedReport,
      reports: recalculated.reports,
      treasury: recalculated.treasury,
      notification,
    },
  });

  await sendFcmPushForNotification(notification, req).catch((err) =>
    console.error('FCM push failed (kas-report:created):', err)
  );

  res.status(201).json({
    report: savedReport,
    reports: recalculated.reports,
    treasury: recalculated.treasury,
    notification,
  });
});

app.patch('/api/kas-reports/:id', requirePengurusPermission('input_kas'), (req: AuthedRequest, res) => {
  const { id } = req.params;
  const currentReports = state.divisionReports || [];
  const idx = currentReports.findIndex((r) => r.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Laporan kas divisi tidak ditemukan.' });
    return;
  }

  const existing = currentReports[idx];
  const body = (req.body || {}) as Partial<{
    divisionId: DivisionId;
    date: string;
    openingBalance: number;
    openingBalanceOverride: boolean;
    incomes: CashEntryLine[];
    expenses: CashEntryLine[];
    notes: string;
    recordedBy: string;
  }>;

  const divisionId = body.divisionId ?? existing.divisionId;
  const date = (body.date ?? existing.date).trim();
  const monthKey = date.slice(0, 7);
  if (!isValidDivision(divisionId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Divisi atau tanggal laporan kas tidak valid.' });
    return;
  }

  const incomes =
    body.incomes !== undefined ? sanitizeCashLines(body.incomes, 'in') : existing.incomes;
  const expenses =
    body.expenses !== undefined ? sanitizeCashLines(body.expenses, 'out') : existing.expenses;
  const openingBalanceOverride =
    typeof body.openingBalanceOverride === 'boolean'
      ? body.openingBalanceOverride
      : Boolean(existing.openingBalanceOverride);
  const openingBalance =
    typeof body.openingBalance === 'number' && Number.isFinite(body.openingBalance)
      ? Math.round(body.openingBalance)
      : existing.openingBalance;

  const updatedDraft: DivisionCashReport = {
    ...existing,
    divisionId,
    date,
    monthKey,
    openingBalance,
    openingBalanceOverride,
    incomes,
    expenses,
    notes:
      body.notes !== undefined
        ? body.notes.trim().slice(0, 400)
        : existing.notes,
    recordedBy: (
      body.recordedBy ??
      existing.recordedBy ??
      req.authUser?.displayName ??
      'Bendahara RT'
    )
      .trim()
      .slice(0, 60),
    updatedAt: new Date().toISOString(),
  };

  const nextReports = currentReports.map((r) => (r.id === id ? updatedDraft : r));
  const recalculated = recalculateReportsAndSyncTreasury(
    nextReports,
    state.treasury,
    state.divisions
  );
  state.divisionReports = recalculated.reports;
  state.treasury = recalculated.treasury;
  saveState(state);

  const savedReport =
    recalculated.reports.find((r) => r.id === id) || updatedDraft;

  broadcastEvent({
    type: 'kas-report:updated',
    payload: {
      report: savedReport,
      reports: recalculated.reports,
      treasury: recalculated.treasury,
    },
  });

  res.json({
    report: savedReport,
    reports: recalculated.reports,
    treasury: recalculated.treasury,
  });
});

app.delete('/api/kas-reports/:id', requirePengurusPermission('input_kas'), (req, res) => {
  const { id } = req.params;
  const currentReports = state.divisionReports || [];
  if (!currentReports.some((r) => r.id === id)) {
    res.status(404).json({ error: 'Laporan kas divisi tidak ditemukan.' });
    return;
  }

  const remainingReports = currentReports.filter((r) => r.id !== id);
  const recalculated = recalculateReportsAndSyncTreasury(
    remainingReports,
    state.treasury,
    state.divisions
  );
  state.divisionReports = recalculated.reports;
  state.treasury = recalculated.treasury;
  saveState(state);

  broadcastEvent({
    type: 'kas-report:deleted',
    payload: {
      reportId: id,
      reports: recalculated.reports,
      treasury: recalculated.treasury,
    },
  });

  res.json({
    ok: true,
    reportId: id,
    reports: recalculated.reports,
    treasury: recalculated.treasury,
  });
});

app.put('/api/divisions/reorder', requirePengurusPermission('kelola_divisi'), (req, res) => {
  const body = (req.body || {}) as Partial<{ orderedIds: string[] }>;
  if (!Array.isArray(body.orderedIds) || body.orderedIds.length === 0) {
    res.status(400).json({ error: 'Daftar urutan divisi tidak valid.' });
    return;
  }

  const byId = new Map(state.divisions.map((d) => [d.id, d]));
  const reordered: DivisionInfo[] = [];
  for (const id of body.orderedIds) {
    const found = byId.get(id);
    if (found) {
      reordered.push(found);
      byId.delete(id);
    }
  }
  for (const leftover of byId.values()) {
    reordered.push(leftover);
  }

  state.divisions = reordered;
  saveState(state);

  broadcastEvent({
    type: 'divisions:reordered',
    payload: { divisions: reordered },
  });

  res.json({ divisions: reordered });
});

app.post('/api/divisions', requirePengurusPermission('kelola_divisi'), (req, res) => {
  const body = req.body as Partial<{
    name: string;
    shortName: string;
    coordinator: string;
    description: string;
    annualBudget: number;
  }>;

  const name = (body.name || '').trim();
  const shortName = (body.shortName || '').trim();
  const coordinator = (body.coordinator || '').trim();
  const description = (body.description || '').trim();
  const annualBudget =
    typeof body.annualBudget === 'number' && Number.isFinite(body.annualBudget)
      ? Math.max(0, Math.round(body.annualBudget))
      : 10000000;

  if (!name || !shortName || !coordinator) {
    res.status(400).json({ error: 'Mohon lengkapi nama divisi, nama singkat, dan koordinator.' });
    return;
  }

  const baseSlug = shortName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'divisi';
  let id = baseSlug;
  if (state.divisions.some((d) => d.id === id)) {
    id = `${baseSlug}-${Date.now().toString().slice(-4)}`;
  }

  const division: DivisionInfo = {
    id,
    name: name.slice(0, 90),
    shortName: shortName.slice(0, 32),
    coordinator: coordinator.slice(0, 70),
    description: (description || `Pengelolaan program dan kas ${name}.`).slice(0, 260),
    annualBudget,
  };

  state.divisions = [...state.divisions, division];
  saveState(state);

  broadcastEvent({
    type: 'division:created',
    payload: { division },
  });

  res.status(201).json({ division });
});

app.patch('/api/divisions/:id', requirePengurusPermission('kelola_divisi', 'edit_pengurus'), (req, res) => {
  const { id } = req.params;
  const idx = state.divisions.findIndex((d) => d.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Divisi kas tidak ditemukan.' });
    return;
  }

  const existing = state.divisions[idx];
  const body = req.body as Partial<DivisionInfo>;
  const name = (body.name ?? existing.name).trim();
  const shortName = (body.shortName ?? existing.shortName).trim();
  const coordinator = (body.coordinator ?? existing.coordinator).trim();

  if (!name || !shortName || !coordinator) {
    res.status(400).json({ error: 'Nama divisi, nama singkat, dan koordinator wajib diisi.' });
    return;
  }

  const annualBudget =
    typeof body.annualBudget === 'number' && Number.isFinite(body.annualBudget)
      ? Math.max(0, Math.round(body.annualBudget))
      : existing.annualBudget;

  const rawDivPhoto = body.photoUrl !== undefined ? body.photoUrl.trim() : undefined;
  const sanitizedDivPhoto =
    rawDivPhoto !== undefined ? (rawDivPhoto ? sanitizeImageInput(rawDivPhoto) : undefined) : existing.photoUrl;
  if (rawDivPhoto && !sanitizedDivPhoto) {
    res.status(400).json({ error: 'Format atau ukuran foto koordinator tidak valid.' });
    return;
  }

  const updated: DivisionInfo = {
    ...existing,
    name: name.slice(0, 90),
    shortName: shortName.slice(0, 32),
    coordinator: coordinator.slice(0, 70),
    description: ((body.description ?? existing.description) || '').trim().slice(0, 260),
    annualBudget,
    photoUrl: sanitizedDivPhoto,
  };

  state.divisions = state.divisions.map((d) => (d.id === id ? updated : d));
  saveState(state);

  broadcastEvent({
    type: 'division:updated',
    payload: { division: updated },
  });

  res.json({ division: updated });
});

app.delete('/api/divisions/:id', requirePengurusPermission('kelola_divisi'), (req, res) => {
  const { id } = req.params;
  const target = state.divisions.find((d) => d.id === id);
  if (!target) {
    res.status(404).json({ error: 'Divisi kas tidak ditemukan.' });
    return;
  }

  if (state.divisions.length <= 1) {
    res.status(400).json({ error: 'Minimal harus tersedia 1 divisi kas aktif.' });
    return;
  }

  state.divisions = state.divisions.filter((d) => d.id !== id);
  state.treasury = state.treasury.filter((t) => t.divisionId !== id);
  state.divisionReports = (state.divisionReports || []).filter((r) => r.divisionId !== id);
  saveState(state);

  broadcastEvent({
    type: 'division:deleted',
    payload: { divisionId: id },
  });

  res.json({ ok: true, divisionId: id });
});

app.post('/api/activities', requirePengurusPermission('tambah_agenda'), (req, res) => {
  const body = req.body as Partial<{
    title: string;
    category: string;
    divisionId: DivisionId;
    date: string;
    time: string;
    location: string;
    summary: string;
    details: string;
    coordinator: string;
  }>;

  const title = (body.title || '').trim();
  const divisionId = (typeof body.divisionId === 'string' ? body.divisionId.trim() : '').slice(0, 60);
  const date = (body.date || '').trim();
  const time = (body.time || '').trim();
  const location = (body.location || '').trim();
  const summary = (body.summary || '').trim();

  if (!title || !divisionId || !date || !location || !summary) {
    res.status(400).json({ error: 'Mohon lengkapi judul, divisi, tanggal, lokasi, dan ringkasan kegiatan.' });
    return;
  }

  const activity: ActivityItem = {
    id: `act-${Date.now()}`,
    title: title.slice(0, 140),
    category: (body.category || 'Warga').trim().slice(0, 40),
    divisionId,
    date,
    time: time || '08:00 – selesai WIB',
    location: location.slice(0, 120),
    summary: summary.slice(0, 260),
    details: (body.details || summary).trim().slice(0, 800),
    coordinator: (
      body.coordinator || `Pengurus ${state.siteSettings.regionCode || 'RT 01 / RW 05'}`
    )
      .trim()
      .slice(0, 80),
    attendeesCount: 1,
    status: 'Terjadwal',
  };

  state.activities = [activity, ...state.activities];
  saveState(state);

  broadcastEvent({
    type: 'activity:created',
    payload: { activity },
  });

  res.status(201).json({ activity });
});

app.post('/api/agenda', requirePengurusPermission('tambah_agenda'), async (req, res) => {
  const body = req.body as Partial<{
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    location: string;
    divisionId: DivisionId;
    category: string;
    description: string;
  }>;

  const title = (body.title || '').trim();
  const date = (body.date || '').trim();
  const divisionId = (typeof body.divisionId === 'string' ? body.divisionId.trim() : '').slice(0, 60);
  const location = (body.location || '').trim();

  if (!title || !date || !divisionId || !location) {
    res.status(400).json({ error: 'Mohon lengkapi judul, tanggal, divisi penyelenggara, dan lokasi agenda.' });
    return;
  }

  const now = new Date().toISOString();
  const agendaItem: AgendaItem = {
    id: `agd-${Date.now()}`,
    title: title.slice(0, 120),
    date,
    startTime: (body.startTime || '08:00').slice(0, 10),
    endTime: (body.endTime || '10:00').slice(0, 10),
    location: location.slice(0, 100),
    divisionId,
    category: (body.category || 'Kegiatan RT').trim().slice(0, 40),
    description: (body.description || `Agenda resmi warga ${state.siteSettings.regionCode}.`).trim().slice(0, 300),
    rsvpCount: 1,
  };

  const notification: NotificationItem = {
    id: `notif-${Date.now()}`,
    type: 'agenda_new',
    title: `Agenda Baru: ${agendaItem.title}`,
    message: `${agendaItem.date} (${agendaItem.startTime}–${agendaItem.endTime} WIB) di ${agendaItem.location}.`,
    timestamp: now,
    read: false,
  };

  state.agenda = [...state.agenda, agendaItem].sort((a, b) => a.date.localeCompare(b.date));
  state.notifications = [notification, ...state.notifications].slice(0, 60);
  saveState(state);

  broadcastEvent({
    type: 'agenda:created',
    payload: { agenda: agendaItem, notification },
  });

  await sendFcmPushForNotification(notification, req).catch((err) =>
    console.error('FCM push failed (agenda:created):', err)
  );

  res.status(201).json({ agenda: agendaItem, notification });
});

app.post('/api/agenda/:id/rsvp', (req, res) => {
  const { id } = req.params;
  const idx = state.agenda.findIndex((a) => a.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Agenda tidak ditemukan.' });
    return;
  }

  const body = (req.body || {}) as Partial<{
    attending: boolean;
    attendeeId: string;
    name: string;
    block: string;
  }>;

  const existing = state.agenda[idx];
  const currentAttendees = Array.isArray(existing.attendees) ? existing.attendees : [];

  if (body.attending === false) {
    const nextAttendees = body.attendeeId
      ? currentAttendees.filter((att) => att.id !== body.attendeeId)
      : currentAttendees;
    const updated: AgendaItem = {
      ...existing,
      rsvpCount: Math.max(0, existing.rsvpCount - 1),
      attendees: nextAttendees,
    };
    state.agenda[idx] = updated;
    saveState(state);

    broadcastEvent({
      type: 'agenda:updated',
      payload: { agenda: updated },
    });

    res.json({ agenda: updated });
    return;
  }

  const name = (body.name || 'Warga RT 01').trim().slice(0, 80);
  const block = (body.block || 'RT 01 / RW 05').trim().slice(0, 40);
  const attendee: AgendaAttendee = {
    id: `att-${Date.now()}`,
    name,
    block,
    timestamp: new Date().toISOString(),
  };

  const updated: AgendaItem = {
    ...existing,
    rsvpCount: existing.rsvpCount + 1,
    attendees: [attendee, ...currentAttendees],
  };
  state.agenda[idx] = updated;
  saveState(state);

  broadcastEvent({
    type: 'agenda:updated',
    payload: { agenda: updated },
  });

  res.json({ agenda: updated, attendee });
});

app.patch('/api/agenda/:id', requirePengurusPermission('tambah_agenda'), (req, res) => {
  const { id } = req.params;
  const idx = state.agenda.findIndex((a) => a.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Agenda tidak ditemukan.' });
    return;
  }

  const existing = state.agenda[idx];
  const body = (req.body || {}) as Partial<{
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    location: string;
    divisionId: DivisionId;
    category: string;
    description: string;
  }>;

  const title = (body.title ?? existing.title).trim();
  const date = (body.date ?? existing.date).trim();
  const divisionId = (
    typeof body.divisionId === 'string' ? body.divisionId.trim() : existing.divisionId
  ).slice(0, 60);
  const location = (body.location ?? existing.location).trim();

  if (!title || !date || !divisionId || !location) {
    res.status(400).json({ error: 'Mohon lengkapi judul, tanggal, divisi penyelenggara, dan lokasi agenda.' });
    return;
  }

  const updated: AgendaItem = {
    ...existing,
    title: title.slice(0, 120),
    date,
    startTime: ((body.startTime ?? existing.startTime) || '08:00').slice(0, 10),
    endTime: ((body.endTime ?? existing.endTime) || '10:00').slice(0, 10),
    location: location.slice(0, 100),
    divisionId,
    category: ((body.category ?? existing.category) || 'Kegiatan RT').trim().slice(0, 40),
    description: ((body.description ?? existing.description) || '').trim().slice(0, 300),
  };

  state.agenda = state.agenda
    .map((a) => (a.id === id ? updated : a))
    .sort((a, b) => a.date.localeCompare(b.date));
  saveState(state);

  broadcastEvent({
    type: 'agenda:updated',
    payload: { agenda: updated },
  });

  res.json({ agenda: updated });
});

app.delete('/api/agenda/:id', requirePengurusPermission('tambah_agenda'), (req, res) => {
  const { id } = req.params;
  const exists = state.agenda.some((a) => a.id === id);
  if (!exists) {
    res.status(404).json({ error: 'Agenda tidak ditemukan.' });
    return;
  }

  state.agenda = state.agenda.filter((a) => a.id !== id);
  saveState(state);

  broadcastEvent({
    type: 'agenda:deleted',
    payload: { agendaId: id },
  });

  res.json({ ok: true, agendaId: id });
});

app.delete('/api/agenda/mockups/all', requirePengurusPermission('tambah_agenda'), (_req, res) => {
  const MOCK_IDS = new Set(['agd-1', 'agd-2', 'agd-3', 'agd-4']);
  const removedIds = state.agenda.filter((a) => MOCK_IDS.has(a.id)).map((a) => a.id);
  if (removedIds.length > 0) {
    state.agenda = state.agenda.filter((a) => !MOCK_IDS.has(a.id));
    saveState(state);
    for (const agendaId of removedIds) {
      broadcastEvent({
        type: 'agenda:deleted',
        payload: { agendaId },
      });
    }
  }
  res.json({ ok: true, removedCount: removedIds.length, removedIds });
});

app.get(
  [
    '/api/news/:id/image',
    '/api/news/:id/image.:ext',
    '/api/news/:id/og-:hash.:ext',
  ],
  async (req, res) => {
    const { id } = req.params;
    const item = state.news.find((n) => n.id === id);
    if (!item) {
      res.status(404).json({ error: 'Berita tidak ditemukan.' });
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    const rawImg = (
      item.imageUrl ||
      (Array.isArray(item.images) ? item.images[0] : '') ||
      ''
    ).trim();
    const dataMatch =
      /^data:(image\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i.exec(
        rawImg
      );
    if (dataMatch) {
      const mimeType =
        dataMatch[1].toLowerCase() === 'image/jpg'
          ? 'image/jpeg'
          : dataMatch[1].toLowerCase();
      const buf = Buffer.from(dataMatch[2].replace(/\s+/g, ''), 'base64');
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.status(200).send(buf);
      return;
    }

    if (/^https?:\/\//i.test(rawImg)) {
      try {
        const upstream = await fetch(rawImg, {
          signal: AbortSignal.timeout(5000),
          headers: { 'User-Agent': 'PortalWargaBot/1.0' },
        });
        const contentType = upstream.headers.get('content-type') || '';
        if (upstream.ok && contentType.startsWith('image/')) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          res.setHeader('Content-Type', contentType.split(';')[0]);
          res.setHeader('Content-Length', String(buf.length));
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.status(200).send(buf);
          return;
        }
      } catch {
        // Fallback to redirect below if direct proxy fails
      }
      res.redirect(302, rawImg);
      return;
    }

    if (rawImg.startsWith('/')) {
      const resolved = resolvePublicAssetPath(rawImg);
      if (resolved) {
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.sendFile(resolved);
        return;
      }
      if (!rawImg.startsWith('/api/')) {
        const assetUrl = `${resolveRequestOrigin(req)}${rawImg}`;
        try {
          const upstream = await fetch(assetUrl, {
            signal: AbortSignal.timeout(5000),
            headers: { 'User-Agent': 'PortalWargaBot/1.0' },
          });
          const contentType = upstream.headers.get('content-type') || '';
          if (upstream.ok && contentType.startsWith('image/')) {
            const buf = Buffer.from(await upstream.arrayBuffer());
            res.setHeader('Content-Type', contentType.split(';')[0]);
            res.setHeader('Content-Length', String(buf.length));
            res.setHeader('Cache-Control', 'public, max-age=3600');
            res.status(200).send(buf);
            return;
          }
        } catch {
          // Fallback to redirect below
        }
        res.redirect(302, assetUrl);
        return;
      }
    }

    const compactFallback = resolvePublicAssetPath('/assets/og-fallback.jpg');
    if (compactFallback) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.sendFile(compactFallback);
      return;
    }

    const fallbackLogo = resolvePublicAssetPath(
      '/assets/aistudio/500309821_1300971965363211_2221899409798109426_n__1__55125c15.png'
    );
    if (fallbackLogo) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.sendFile(fallbackLogo);
      return;
    }
    res.status(404).end();
  }
);

const MAX_NEWS_IMAGES = 6;

function stripServerNewsImageTokens(text: string): string {
  return (text || '')
    .replace(/\[(?:FOTO|GAMBAR)\s+\d+\]/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function sanitizeNewsImagesList(rawList: unknown): { ok: true; images: string[] } | { ok: false } {
  if (!Array.isArray(rawList)) return { ok: false };
  const result: string[] = [];
  for (const entry of rawList) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const sanitized = sanitizeImageInput(trimmed);
    if (!sanitized) return { ok: false };
    result.push(sanitized);
    if (result.length >= MAX_NEWS_IMAGES) break;
  }
  return { ok: true, images: result };
}

app.post('/api/news', requirePengurusPermission('buat_berita'), (req, res) => {
  const body = req.body as Partial<{
    title: string;
    category: string;
    divisionId: string;
    summary: string;
    content: string;
    author: string;
    imageUrl: string;
    images: string[];
  }>;

  const title = (body.title || '').trim();
  const content = (body.content || '').trim();
  const summary = (body.summary || '').trim();
  const rawDivision = typeof body.divisionId === 'string' ? body.divisionId.trim().slice(0, 60) : '';
  const divisionId = rawDivision && rawDivision !== 'umum' ? rawDivision : undefined;

  if (!title || !content) {
    res.status(400).json({ error: 'Judul berita dan isi berita wajib diisi.' });
    return;
  }

  let nextImages: string[] = [];
  if (Array.isArray(body.images)) {
    const parsed = sanitizeNewsImagesList(body.images);
    if (!parsed.ok) {
      res.status(400).json({ error: 'Format atau ukuran salah satu foto berita tidak valid.' });
      return;
    }
    nextImages = parsed.images;
  } else {
    const rawImage = (body.imageUrl || '').trim();
    const single = rawImage ? sanitizeImageInput(rawImage) : undefined;
    if (rawImage && !single) {
      res.status(400).json({ error: 'Format atau ukuran foto berita tidak valid.' });
      return;
    }
    if (single) nextImages = [single];
  }

  const now = new Date().toISOString();
  const cleanSnippet = stripServerNewsImageTokens(content);
  const newsItem: NewsItem = {
    id: `news-${Date.now()}`,
    title: title.slice(0, 140),
    category: (body.category || 'Pengumuman').trim().slice(0, 40),
    divisionId,
    summary: (summary || cleanSnippet.slice(0, 160)).slice(0, 220),
    content: content.slice(0, 4000),
    author: (body.author || 'Pengurus RT 01 / RW 05').trim().slice(0, 80),
    publishedAt: now,
    imageUrl: nextImages[0],
    images: nextImages.length > 0 ? nextImages : undefined,
  };

  state.news = [newsItem, ...state.news];
  saveState(state);

  broadcastEvent({
    type: 'news:created',
    payload: { news: newsItem },
  });

  res.status(201).json({ news: newsItem });
});

app.patch('/api/news/:id', requirePengurusPermission('buat_berita'), (req, res) => {
  const { id } = req.params;
  const idx = state.news.findIndex((n) => n.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Berita tidak ditemukan.' });
    return;
  }

  const existing = state.news[idx];
  const body = (req.body || {}) as Partial<{
    title: string;
    category: string;
    divisionId: string;
    summary: string;
    content: string;
    author: string;
    imageUrl: string;
    images: string[];
  }>;

  const title = (body.title ?? existing.title).trim();
  const content = (body.content ?? existing.content).trim();
  if (!title || !content) {
    res.status(400).json({ error: 'Judul berita dan isi berita wajib diisi.' });
    return;
  }

  let nextImages: string[] = Array.isArray(existing.images) && existing.images.length > 0
    ? existing.images.filter(Boolean)
    : existing.imageUrl
      ? [existing.imageUrl]
      : [];

  if (body.images !== undefined) {
    const parsed = sanitizeNewsImagesList(body.images);
    if (!parsed.ok) {
      res.status(400).json({ error: 'Format atau ukuran salah satu foto berita tidak valid.' });
      return;
    }
    nextImages = parsed.images;
  } else if (body.imageUrl !== undefined) {
    const rawImage = body.imageUrl.trim();
    const sanitizedImage = rawImage ? sanitizeImageInput(rawImage) : undefined;
    if (rawImage && !sanitizedImage) {
      res.status(400).json({ error: 'Format atau ukuran foto berita tidak valid.' });
      return;
    }
    nextImages = sanitizedImage ? [sanitizedImage] : [];
  }

  let nextDivisionId = existing.divisionId;
  if (body.divisionId !== undefined) {
    const cleaned = typeof body.divisionId === 'string' ? body.divisionId.trim().slice(0, 60) : '';
    nextDivisionId = cleaned && cleaned !== 'umum' ? cleaned : undefined;
  }

  const summaryInput = body.summary !== undefined ? body.summary.trim() : existing.summary;
  const cleanSnippet = stripServerNewsImageTokens(content);
  const updated: NewsItem = {
    ...existing,
    title: title.slice(0, 140),
    category: ((body.category ?? existing.category) || 'Pengumuman').trim().slice(0, 40),
    divisionId: nextDivisionId,
    summary: (summaryInput || cleanSnippet.slice(0, 160)).slice(0, 220),
    content: content.slice(0, 4000),
    author: ((body.author ?? existing.author) || 'Pengurus RT 01 / RW 05').trim().slice(0, 80),
    imageUrl: nextImages[0],
    images: nextImages.length > 0 ? nextImages : undefined,
  };

  state.news[idx] = updated;
  saveState(state);

  broadcastEvent({
    type: 'news:updated',
    payload: { news: updated },
  });

  res.json({ news: updated });
});

app.delete('/api/news/:id', requirePengurusPermission('buat_berita'), (req, res) => {
  const { id } = req.params;
  const exists = state.news.some((n) => n.id === id);
  if (!exists) {
    res.status(404).json({ error: 'Berita tidak ditemukan.' });
    return;
  }

  state.news = state.news.filter((n) => n.id !== id);
  saveState(state);

  broadcastEvent({
    type: 'news:deleted',
    payload: { newsId: id },
  });

  res.json({ ok: true, newsId: id });
});

app.post('/api/notulen', requirePengurusPermission('kelola_notulen'), (req, res) => {
  const body = (req.body || {}) as Partial<{
    divisionId: DivisionId;
    host: string;
    title: string;
    date: string;
    time: string;
    location: string;
    leader: string;
    noteTaker: string;
    attendeesCount: number;
    agendaTopics: string;
    decisions: string;
  }>;

  const title = (body.title || '').trim();
  const date = (body.date || '').trim();
  const host = (body.host || '').trim().slice(0, 120);
  const divisionId = (body.divisionId || 'Rapat Warga RT').trim().slice(0, 60);
  const agendaTopics = (body.agendaTopics || '').trim();
  const decisions = (body.decisions || '').trim();

  if (!title || !date || !decisions) {
    res.status(400).json({ error: 'Judul rapat, tanggal, dan hasil keputusan wajib diisi.' });
    return;
  }

  const now = new Date().toISOString();
  const monthTag = date.slice(0, 7) || new Date().toISOString().slice(0, 7);
  const seq = String(state.notulen.length + 1).padStart(2, '0');
  const notulenItem: MeetingNoteItem = {
    id: `not-${Date.now()}`,
    referenceCode: `NOT-${monthTag}-${seq}`,
    divisionId,
    host: host || undefined,
    title: title.slice(0, 140),
    date,
    time: (body.time || '19:30 – 21:00 WIB').trim().slice(0, 40),
    location: (body.location || host || state.siteSettings.locationName || 'Rumah Warga').trim().slice(0, 100),
    leader: (body.leader || 'Ketua / Pengurus RT').trim().slice(0, 80),
    noteTaker: (body.noteTaker || 'Sekretaris RT').trim().slice(0, 80),
    attendeesCount: Math.max(0, Math.round(Number(body.attendeesCount) || 0)),
    agendaTopics: (agendaTopics || title).slice(0, 1000),
    decisions: decisions.slice(0, 2500),
    createdAt: now,
  };

  state.notulen = [notulenItem, ...state.notulen].sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  saveState(state);

  broadcastEvent({
    type: 'notulen:created',
    payload: { notulen: notulenItem },
  });

  res.status(201).json({ notulen: notulenItem });
});

app.patch('/api/notulen/:id', requirePengurusPermission('kelola_notulen'), (req, res) => {
  const { id } = req.params;
  const idx = state.notulen.findIndex((n) => n.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Notulen rapat tidak ditemukan.' });
    return;
  }

  const existing = state.notulen[idx];
  const body = (req.body || {}) as Partial<{
    divisionId: DivisionId;
    host: string;
    title: string;
    date: string;
    time: string;
    location: string;
    leader: string;
    noteTaker: string;
    attendeesCount: number;
    agendaTopics: string;
    decisions: string;
  }>;

  const divisionId = ((body.divisionId ?? existing.divisionId) || 'Rapat Warga RT').trim().slice(0, 60);
  const title = (body.title ?? existing.title).trim();
  const date = (body.date ?? existing.date).trim();
  const decisions = (body.decisions ?? existing.decisions).trim();
  if (!title || !date || !decisions) {
    res.status(400).json({ error: 'Judul rapat, tanggal, dan hasil keputusan wajib diisi.' });
    return;
  }

  const nextHost =
    body.host !== undefined ? body.host.trim().slice(0, 120) || undefined : existing.host;

  const updated: MeetingNoteItem = {
    ...existing,
    divisionId,
    host: nextHost,
    title: title.slice(0, 140),
    date,
    time: ((body.time ?? existing.time) || '19:30 – 21:00 WIB').trim().slice(0, 40),
    location: ((body.location ?? existing.location) || nextHost || state.siteSettings.locationName).trim().slice(0, 100),
    leader: ((body.leader ?? existing.leader) || 'Ketua / Pengurus RT').trim().slice(0, 80),
    noteTaker: ((body.noteTaker ?? existing.noteTaker) || 'Sekretaris RT').trim().slice(0, 80),
    attendeesCount:
      body.attendeesCount !== undefined
        ? Math.max(0, Math.round(Number(body.attendeesCount) || 0))
        : existing.attendeesCount,
    agendaTopics: ((body.agendaTopics ?? existing.agendaTopics) || title).trim().slice(0, 1000),
    decisions: decisions.slice(0, 2500),
  };

  state.notulen = state.notulen
    .map((n) => (n.id === id ? updated : n))
    .sort((a, b) => b.date.localeCompare(a.date));
  saveState(state);

  broadcastEvent({
    type: 'notulen:updated',
    payload: { notulen: updated },
  });

  res.json({ notulen: updated });
});

app.delete('/api/notulen/:id', requirePengurusPermission('kelola_notulen'), (req, res) => {
  const { id } = req.params;
  const exists = state.notulen.some((n) => n.id === id);
  if (!exists) {
    res.status(404).json({ error: 'Notulen rapat tidak ditemukan.' });
    return;
  }

  state.notulen = state.notulen.filter((n) => n.id !== id);
  saveState(state);

  broadcastEvent({
    type: 'notulen:deleted',
    payload: { notulenId: id },
  });

  res.json({ ok: true, notulenId: id });
});

app.patch('/api/notifications/read', (req, res) => {
  const body = req.body as Partial<{ id: string; all: boolean }>;
  if (body.all) {
    state.notifications = state.notifications.map((n) => ({ ...n, read: true }));
    saveState(state);
    broadcastEvent({ type: 'notifications:read', payload: { all: true } });
    res.json({ ok: true });
    return;
  }
  if (body.id) {
    state.notifications = state.notifications.map((n) =>
      n.id === body.id ? { ...n, read: true } : n
    );
    saveState(state);
    broadcastEvent({ type: 'notifications:read', payload: { id: body.id } });
    res.json({ ok: true });
    return;
  }
  res.status(400).json({ error: 'Parameter id atau all diperlukan.' });
});

app.delete('/api/notifications/:id', requirePengurusPermission('kelola_notifikasi'), (req, res) => {
  const { id } = req.params;
  const exists = state.notifications.some((n) => n.id === id);
  if (!exists) {
    res.status(404).json({ error: 'Notifikasi tidak ditemukan.' });
    return;
  }

  state.notifications = state.notifications.filter((n) => n.id !== id);
  saveState(state);

  broadcastEvent({
    type: 'notification:deleted',
    payload: { notificationId: id },
  });

  res.json({ ok: true, notificationId: id });
});

app.delete('/api/notifications', requirePengurusPermission('kelola_notifikasi'), (_req, res) => {
  state.notifications = [];
  saveState(state);

  broadcastEvent({
    type: 'notifications:cleared',
    payload: {},
  });

  res.json({ ok: true });
});

const VALID_ALERT_CATEGORIES: UrgentAlertCategory[] = [
  'kebakaran',
  'banjir',
  'gempa',
  'kejahatan',
];

function defaultAlertTitle(category: UrgentAlertCategory, deceasedName?: string): string {
  if (category === 'kebakaran') return 'Siaga Darurat Kebakaran';
  if (category === 'banjir') return 'Peringatan Darurat Banjir';
  if (category === 'gempa') return 'Peringatan Darurat Gempa Bumi';
  if (category === 'kejahatan') return 'Peringatan Waspada Kejahatan';
  if (category === 'bencana') return 'Peringatan Darurat Bencana';
  return deceasedName ? `Berita Duka: ${deceasedName}` : 'Berita Duka Warga';
}

app.post('/api/alerts', requirePengurusPermission('alert_prioritas'), async (req: AuthedRequest, res) => {
  const body = (req.body || {}) as Partial<{
    category: UrgentAlertCategory;
    title: string;
    deceasedName: string;
    location: string;
    message: string;
  }>;

  const category = body.category;
  if (!category || !VALID_ALERT_CATEGORIES.includes(category)) {
    res.status(400).json({
      error: 'Kategori alert harus Kebakaran, Banjir, Gempa, atau Kejahatan.',
    });
    return;
  }

  const message = (body.message || '').trim();
  if (!message) {
    res.status(400).json({ error: 'Pesan atau instruksi darurat wajib diisi.' });
    return;
  }

  const deceasedName =
    category === 'kematian'
      ? (body.deceasedName || '').trim().slice(0, 100) || undefined
      : undefined;
  const location = (body.location || '').trim().slice(0, 120) || undefined;
  const rawTitle = (body.title || '').trim();
  const title = (rawTitle || defaultAlertTitle(category, deceasedName)).slice(0, 140);

  const alertItem: UrgentAlertItem = {
    id: `alert-${Date.now()}`,
    category,
    title,
    deceasedName,
    location,
    message: message.slice(0, 1000),
    createdBy: req.authUser?.displayName || 'Pengurus RT',
    createdAt: new Date().toISOString(),
    active: true,
  };

  state.alerts = [alertItem, ...(state.alerts || [])].slice(0, 50);
  saveState(state);

  broadcastEvent({
    type: 'alert:created',
    payload: { alert: alertItem },
  });

  await sendFcmPushForAlert(alertItem, req).catch((err) =>
    console.error('FCM alert push error:', err)
  );

  res.status(201).json({ alert: alertItem });
});

app.patch('/api/alerts/:id/resolve', requirePengurusPermission('alert_prioritas'), (req, res) => {
  const { id } = req.params;
  const idx = (state.alerts || []).findIndex((a) => a.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Alert prioritas tidak ditemukan.' });
    return;
  }

  const body = (req.body || {}) as Partial<{ active: boolean }>;
  const nextActive = typeof body.active === 'boolean' ? body.active : false;
  const existing = state.alerts[idx];

  const updated: UrgentAlertItem = {
    ...existing,
    active: nextActive,
    resolvedAt: nextActive ? undefined : new Date().toISOString(),
  };

  state.alerts = state.alerts.map((a) => (a.id === id ? updated : a));
  saveState(state);

  broadcastEvent({
    type: 'alert:updated',
    payload: { alert: updated },
  });

  res.json({ alert: updated });
});

app.delete('/api/alerts/:id', requirePengurusPermission('alert_prioritas'), (req, res) => {
  const { id } = req.params;
  const exists = (state.alerts || []).some((a) => a.id === id);
  if (!exists) {
    res.status(404).json({ error: 'Alert prioritas tidak ditemukan.' });
    return;
  }

  state.alerts = state.alerts.filter((a) => a.id !== id);
  saveState(state);

  broadcastEvent({
    type: 'alert:deleted',
    payload: { alertId: id },
  });

  res.json({ ok: true, alertId: id });
});

// --- Generator Surat Otomatis (Private Authenticated Pengurus Endpoints) ---
function assertSupabaseLettersReady(res: express.Response): boolean {
  if (isSupabaseActive() && lettersTableMissing) {
    res.status(503).json({
      code: 'LETTERS_TABLE_MISSING',
      error:
        'Tabel rt_letters_store di Supabase belum dibuat. Jalankan skrip terbaru supabase/schema.sql di SQL Editor Supabase.',
    });
    return false;
  }
  return true;
}

app.get(
  '/api/letters/workspace',
  requirePengurusPermission('surat_undangan'),
  (_req, res) => {
    if (!assertSupabaseLettersReady(res)) return;
    res.json({
      settings: lettersStore.settings,
      letters: lettersStore.letters,
    });
  }
);

app.put(
  '/api/letters/settings',
  requirePengurusPermission('surat_undangan'),
  (req, res) => {
    if (!assertSupabaseLettersReady(res)) return;
    const rawSettings = (req.body as { settings?: unknown })?.settings ?? req.body;
    if (!rawSettings || typeof rawSettings !== 'object') {
      res.status(400).json({ error: 'Format pengaturan surat tidak valid.' });
      return;
    }
    const rawObj = rawSettings as Partial<LetterSettings>;
    const rawKop = rawObj.kop || ({} as Partial<LetterSettings['kop']>);
    const imgFields = [
      rawKop.logoLeftUrl,
      rawKop.logoRightUrl,
      rawObj.ketuaSignatureUrl,
      rawObj.sekretarisSignatureUrl,
      rawObj.stampImageUrl,
    ];
    if (imgFields.some((v) => v !== undefined && !isSafeLetterImageUrl(v))) {
      res.status(400).json({
        error:
          'Format gambar logo/tanda tangan/stempel tidak valid atau melebihi batas ukuran (maks 1.2MB per gambar).',
      });
      return;
    }

    lettersStore.settings = normalizeLetterSettings(rawSettings);
    saveLettersStore(lettersStore);
    res.json({ settings: lettersStore.settings });
  }
);

app.post(
  '/api/letters',
  requirePengurusPermission('surat_undangan'),
  (req: AuthedRequest, res) => {
    if (!assertSupabaseLettersReady(res)) return;
    const body = (req.body || {}) as { formData?: LetterFormData };
    const formData = body.formData;
    if (!formData || typeof formData !== 'object' || !VALID_LETTER_CODES.has(formData.code)) {
      res.status(400).json({ error: 'Data atau jenis surat tidak valid.' });
      return;
    }

    const errors = validateLetterForm(formData);
    if (errors.length > 0) {
      res.status(400).json({ error: errors[0], errors });
      return;
    }

    const { year, romanMonth } = extractDateParts(formData.letterDate);
    const maxSeqInYear = lettersStore.letters
      .filter((l) => l.year === year)
      .reduce((max, l) => Math.max(max, Number(l.seqNumber) || 0), 0);
    const configuredStart = Number(
      lettersStore.settings.startNumberByYear?.[String(year)] || 1
    );
    let seqNumber = Math.max(maxSeqInYear + 1, Number.isFinite(configuredStart) ? configuredStart : 1);

    const regionTag = lettersStore.settings.regionTag || 'RT.01/RW.05';
    let letterNumber = formatLetterNumber(seqNumber, formData.code, formData.letterDate, regionTag);

    // Defensive collision guard
    const usedNumbers = new Set(lettersStore.letters.map((l) => l.letterNumber));
    const usedYearSeq = new Set(
      lettersStore.letters.filter((l) => l.year === year).map((l) => l.seqNumber)
    );
    while (usedYearSeq.has(seqNumber) || usedNumbers.has(letterNumber)) {
      seqNumber += 1;
      letterNumber = formatLetterNumber(seqNumber, formData.code, formData.letterDate, regionTag);
    }

    const now = new Date().toISOString();
    const actor = req.authUser?.displayName || 'Pengurus RT';
    const clonedForm = JSON.parse(JSON.stringify(formData)) as LetterFormData;

    const record: LetterRecord = {
      id: `ltr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      seqNumber,
      year,
      monthRoman: romanMonth,
      code: formData.code,
      letterNumber,
      status: 'active',
      applicantSummary: deriveApplicantSummary(clonedForm),
      primaryNik: derivePrimaryNik(clonedForm),
      formData: clonedForm,
      kopSnapshot: { ...lettersStore.settings.kop },
      regionTagSnapshot: regionTag,
      cityNameSnapshot: lettersStore.settings.cityName || 'Malang',
      renderedText: getEffectiveTextBlocks(clonedForm),
      createdAt: now,
      createdBy: actor,
      updatedAt: now,
      updatedBy: actor,
    };

    lettersStore.letters = [record, ...lettersStore.letters];
    saveLettersStore(lettersStore);

    res.status(201).json({ letter: record });
  }
);

app.patch(
  '/api/letters/:id',
  requirePengurusPermission('surat_undangan'),
  (req: AuthedRequest, res) => {
    if (!assertSupabaseLettersReady(res)) return;
    const { id } = req.params;
    const idx = lettersStore.letters.findIndex((l) => l.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Arsip surat tidak ditemukan.' });
      return;
    }

    const existing = lettersStore.letters[idx];
    if (existing.status === 'cancelled') {
      res.status(400).json({
        error:
          'Surat yang sudah dibatalkan tidak dapat diubah. Gunakan fitur Duplikat untuk membuat surat baru.',
      });
      return;
    }

    const body = (req.body || {}) as { formData?: LetterFormData };
    const formData = body.formData;
    if (!formData || typeof formData !== 'object' || !VALID_LETTER_CODES.has(formData.code)) {
      res.status(400).json({
        error: 'Data atau kategori jenis surat tidak valid.',
      });
      return;
    }

    const errors = validateLetterForm(formData);
    if (errors.length > 0) {
      res.status(400).json({ error: errors[0], errors });
      return;
    }

    const now = new Date().toISOString();
    const actor = req.authUser?.displayName || 'Pengurus RT';
    const clonedForm = JSON.parse(JSON.stringify(formData)) as LetterFormData;

    const { year, romanMonth } = extractDateParts(clonedForm.letterDate);
    const regionTag =
      existing.regionTagSnapshot || lettersStore.settings.regionTag || 'RT.01/RW.05';

    // Pertahankan nomor urut (seqNumber) bila tidak bentrok; perbarui kategori kode / bulan / tahun pada nomor surat
    let seqNumber = existing.seqNumber;
    const otherLetters = lettersStore.letters.filter((l) => l.id !== id);
    const usedNumbers = new Set(otherLetters.map((l) => l.letterNumber));
    const usedYearSeq = new Set(
      otherLetters.filter((l) => l.year === year).map((l) => l.seqNumber)
    );

    let letterNumber = formatLetterNumber(
      seqNumber,
      clonedForm.code,
      clonedForm.letterDate,
      regionTag
    );
    while (usedYearSeq.has(seqNumber) || usedNumbers.has(letterNumber)) {
      seqNumber += 1;
      letterNumber = formatLetterNumber(
        seqNumber,
        clonedForm.code,
        clonedForm.letterDate,
        regionTag
      );
    }

    const updated: LetterRecord = {
      ...existing,
      seqNumber,
      year,
      monthRoman: romanMonth,
      code: clonedForm.code,
      letterNumber,
      applicantSummary: deriveApplicantSummary(clonedForm),
      primaryNik: derivePrimaryNik(clonedForm),
      formData: clonedForm,
      renderedText: getEffectiveTextBlocks(clonedForm),
      updatedAt: now,
      updatedBy: actor,
    };

    lettersStore.letters = lettersStore.letters.map((l) => (l.id === id ? updated : l));
    saveLettersStore(lettersStore);

    res.json({ letter: updated });
  }
);

app.delete(
  '/api/letters/:id',
  requirePengurusPermission('surat_undangan'),
  (req: AuthedRequest, res) => {
    if (!assertSupabaseLettersReady(res)) return;
    const { id } = req.params;
    const existing = lettersStore.letters.find((l) => l.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Arsip surat tidak ditemukan.' });
      return;
    }

    lettersStore.letters = lettersStore.letters.filter((l) => l.id !== id);
    saveLettersStore(lettersStore);

    res.json({ deletedId: id, letterNumber: existing.letterNumber });
  }
);

app.post(
  '/api/letters/:id/cancel',
  requirePengurusPermission('surat_undangan'),
  (req: AuthedRequest, res) => {
    if (!assertSupabaseLettersReady(res)) return;
    const { id } = req.params;
    const idx = lettersStore.letters.findIndex((l) => l.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Arsip surat tidak ditemukan.' });
      return;
    }

    const existing = lettersStore.letters[idx];
    if (existing.status === 'cancelled') {
      res.json({ letter: existing });
      return;
    }

    const reason =
      typeof (req.body as { reason?: string })?.reason === 'string'
        ? (req.body as { reason?: string }).reason!.trim().slice(0, 200)
        : '';
    const now = new Date().toISOString();
    const actor = req.authUser?.displayName || 'Pengurus RT';

    const cancelled: LetterRecord = {
      ...existing,
      status: 'cancelled',
      cancelledAt: now,
      cancelledBy: actor,
      cancelledReason: reason || 'Dibatalkan oleh pengurus',
      updatedAt: now,
      updatedBy: actor,
    };

    lettersStore.letters = lettersStore.letters.map((l) => (l.id === id ? cancelled : l));
    saveLettersStore(lettersStore);

    res.json({ letter: cancelled });
  }
);

app.post(
  '/api/letters/restore',
  requirePengurusPermission('surat_undangan'),
  (req, res) => {
    if (!assertSupabaseLettersReady(res)) return;
    const payload = (req.body || {}) as Partial<LettersWorkspacePayload>;
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.letters)) {
      res.status(400).json({ error: 'File cadangan JSON tidak valid.' });
      return;
    }

    const nextSettings = normalizeLetterSettings(payload.settings);
    const seenNumbers = new Set<string>();
    const seenIds = new Set<string>();
    const validLetters: LetterRecord[] = [];

    for (const rawItem of payload.letters) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      if (
        typeof rawItem.id !== 'string' ||
        !rawItem.id.trim() ||
        typeof rawItem.letterNumber !== 'string' ||
        !rawItem.letterNumber.trim() ||
        !VALID_LETTER_CODES.has(rawItem.code) ||
        !rawItem.formData ||
        typeof rawItem.formData !== 'object'
      ) {
        continue;
      }
      if (seenIds.has(rawItem.id) || seenNumbers.has(rawItem.letterNumber)) {
        continue;
      }
      seenIds.add(rawItem.id);
      seenNumbers.add(rawItem.letterNumber);
      validLetters.push(rawItem);
    }

    lettersStore = {
      settings: nextSettings,
      letters: validLetters,
    };
    saveLettersStore(lettersStore);

    res.json({
      settings: lettersStore.settings,
      letters: lettersStore.letters,
      restoredCount: validLetters.length,
    });
  }
);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  app.get('/favicon.ico', (_req, res) => {
    const logoPath = path.join(
      __dirname,
      isProd ? 'dist' : 'public',
      'assets/aistudio/500309821_1300971965363211_2221899409798109426_n__1__55125c15.png'
    );
    if (fs.existsSync(logoPath)) {
      res.type('image/png').sendFile(logoPath);
      return;
    }
    res.status(404).end();
  });

  if (!isProd) {
    app.get('/Tutorial_Vibe_Coding_AI_Studio.doc', (_req, res) => {
      const docPath = path.join(__dirname, 'Tutorial_Vibe_Coding_AI_Studio.doc');
      if (fs.existsSync(docPath)) {
        res.download(docPath, 'Tutorial_Vibe_Coding_AI_Studio.doc');
        return;
      }
      res.status(404).end();
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get(
      ['/', '/index.html', '/berita/:id', '/notulen/:id', '/agenda/:id'],
      async (req, res, next) => {
        try {
          const shareTarget = resolveShareTargetFromRequest(req);
          if (
            (shareTarget.beritaId || shareTarget.notulenId || shareTarget.agendaId) &&
            isSupabaseActive() &&
            supabaseAdmin
          ) {
            await syncFromSupabase().catch(() => undefined);
          }
          const templatePath = path.join(__dirname, 'index.html');
          const template = fs.readFileSync(templatePath, 'utf-8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, template);
          const finalHtml = injectNewsOpenGraphHtml(transformed, req);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(finalHtml);
        } catch (err) {
          next(err);
        }
      }
    );

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath, { index: false }));
    app.get('/{*splat}', async (req, res) => {
      const shareTarget = resolveShareTargetFromRequest(req);
      if (
        (shareTarget.beritaId || shareTarget.notulenId || shareTarget.agendaId) &&
        isSupabaseActive() &&
        supabaseAdmin
      ) {
        await syncFromSupabase().catch(() => undefined);
      }
      const indexPath = path.join(distPath, 'index.html');
      if (!fs.existsSync(indexPath)) {
        res.status(404).send('Build frontend belum tersedia.');
        return;
      }
      const rawHtml = fs.readFileSync(indexPath, 'utf-8');
      const finalHtml = injectNewsOpenGraphHtml(rawHtml, req);
      res.status(200).set({ 'Content-Type': 'text/html' }).end(finalHtml);
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server?.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Portal Warga RT 01 berjalan di http://0.0.0.0:${PORT}`);
  });
}

if (!IS_SERVERLESS) {
  startServer().catch((err) => {
    console.error('Gagal memulai server:', err);
    process.exit(1);
  });
} else {
  app.get(
    ['/', '/api/index', '/berita/:id', '/notulen/:id', '/agenda/:id'],
    async (req, res) => {
      const shareTarget = resolveShareTargetFromRequest(req);
      if (
        (shareTarget.beritaId || shareTarget.notulenId || shareTarget.agendaId) &&
        isSupabaseActive() &&
        supabaseAdmin
      ) {
        await syncFromSupabase().catch(() => undefined);
      }
      const candidateIndexPaths = [
        path.join(__dirname, 'dist', 'index.html'),
        path.join(__dirname, 'index.html'),
      ];
      const indexPath = candidateIndexPaths.find((p) => fs.existsSync(p));
      if (!indexPath) {
        res.status(404).send('Build frontend belum tersedia.');
        return;
      }
      const rawHtml = fs.readFileSync(indexPath, 'utf-8');
      const finalHtml = injectNewsOpenGraphHtml(rawHtml, req);
      res.status(200).set({ 'Content-Type': 'text/html' }).end(finalHtml);
    }
  );
}

export { app };
export default app;
