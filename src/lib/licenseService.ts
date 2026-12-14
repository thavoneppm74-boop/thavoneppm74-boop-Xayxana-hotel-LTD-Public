import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import installLockConfigRaw from './installLockConfig.json';
import { db, handleFirestoreError, OperationType } from './firebase';
import { addDaysISO, getTodayISO } from '../types/hotel';

export type LicenseMode = 'trial' | 'permanent';
export type LicenseWarningMode = 'interval' | 'specific_days';

export interface SystemLicenseDoc {
  activated: boolean;
  mode: LicenseMode;
  startDate: string;
  durationDays: number;
  warningMode: LicenseWarningMode;
  warningIntervalDays: number;
  warningMaxCount: number;
  warningSpecificDays: number[];
  creatorPassHash: string;
  creatorPassSalt: string;
  installCodeHash: string;
  installCodeSalt: string;
  installLockEnabled: boolean;
  boundProjectId: string;
  contactInfo: string;
  lastRenewedNote: string;
  updatedByUid: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface InstallLockConfig {
  enabled: boolean;
  installCodeHash: string;
  installCodeSalt: string;
  authorizedProjectId: string;
  updatedAt: string;
}

export interface WarningSchedulePoint {
  day: number;
  date: string;
  passed: boolean;
  isToday: boolean;
}

export interface EvaluatedLicenseState {
  configured: boolean;
  needsInstallActivation: boolean;
  isPermanent: boolean;
  isExpired: boolean;
  mode: LicenseMode;
  startDate: string;
  expiryDate: string;
  durationDays: number;
  daysUsed: number;
  daysRemaining: number;
  warningMode: LicenseWarningMode;
  warningIntervalDays: number;
  warningMaxCount: number;
  warningSpecificDays: number[];
  warningDays: number[];
  warningDates: WarningSchedulePoint[];
  activeWarningDay: number | null;
  shouldShowWarningPopup: boolean;
  hasCreatorPasscode: boolean;
  hasInstallCode: boolean;
  installLockEnabled: boolean;
  boundProjectId: string;
  contactInfo: string;
  lastRenewedNote: string;
  clockRollbackDetected: boolean;
}

export const PBKDF2_ITERATIONS = 100_000;
const LICENSE_DOC_ID = 'main';
const LAST_SEEN_DATE_KEY = 'model_app_hotel_sys_last_seen_date_v1';
const DISMISSED_WARN_PREFIX = 'model_app_hotel_sys_warn_ack_v1_';
const LICENSE_CACHE_PREFIX = 'model_app_hotel_sys_license_cache_v1_';

export const BUNDLED_INSTALL_LOCK: InstallLockConfig = {
  enabled: Boolean((installLockConfigRaw as Partial<InstallLockConfig>)?.enabled),
  installCodeHash: String((installLockConfigRaw as Partial<InstallLockConfig>)?.installCodeHash || '').trim(),
  installCodeSalt: String((installLockConfigRaw as Partial<InstallLockConfig>)?.installCodeSalt || '').trim(),
  authorizedProjectId: String(
    (installLockConfigRaw as Partial<InstallLockConfig>)?.authorizedProjectId || ''
  ).trim(),
  updatedAt: String((installLockConfigRaw as Partial<InstallLockConfig>)?.updatedAt || '').trim(),
};

export function getCurrentProjectId(): string {
  return (firebaseAppletConfig.projectId || 'model-apps-all-hotel').trim();
}

export function generateRandomSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashSecretPBKDF2(secret: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const bytes = new Uint8Array(derived);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifySecretPBKDF2(
  secret: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  const cleanSecret = secret.trim();
  if (!cleanSecret || !salt || !expectedHash) return false;
  const computed = await hashSecretPBKDF2(cleanSecret, salt);
  return timingSafeEqualHex(computed, expectedHash);
}

export function diffCalendarDays(startISO: string, endISO: string): number {
  const parse = (iso: string): number => {
    const parts = iso.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
    return Date.UTC(parts[0], parts[1] - 1, parts[2]);
  };
  const ms = parse(endISO) - parse(startISO);
  return Math.floor(ms / 86_400_000);
}

export function computeWarningDays(params: {
  mode: LicenseMode;
  durationDays: number;
  warningMode: LicenseWarningMode;
  warningIntervalDays: number;
  warningMaxCount: number;
  warningSpecificDays: number[];
}): number[] {
  if (params.mode === 'permanent') return [];
  const duration = Math.max(1, Math.floor(params.durationDays || 1));

  if (params.warningMode === 'specific_days') {
    const unique = new Set<number>();
    for (const raw of params.warningSpecificDays) {
      const n = Math.floor(Number(raw));
      if (Number.isFinite(n) && n >= 1 && n < duration) {
        unique.add(n);
      }
    }
    return Array.from(unique).sort((a, b) => a - b);
  }

  const interval = Math.max(1, Math.floor(params.warningIntervalDays || 1));
  const maxCount = Math.max(0, Math.min(50, Math.floor(params.warningMaxCount || 0)));
  if (maxCount === 0) return [];

  const result: number[] = [];
  for (let i = 1; i <= maxCount; i += 1) {
    const candidate = i * interval;
    if (candidate < duration) {
      result.push(candidate);
    } else if (candidate === duration && duration > 1) {
      // If the final periodic warning lands on the exact expiry day (e.g., 30 days, every 10 days x 3),
      // trigger the final warning 1 day before expiry (day 29) so the user receives all 3 warnings before lock.
      const beforeExpiry = duration - 1;
      if (!result.includes(beforeExpiry) && beforeExpiry >= 1) {
        result.push(beforeExpiry);
      }
      break;
    } else {
      break;
    }
  }
  return result.sort((a, b) => a - b);
}

export function parseSpecificDaysInput(text: string, maxDays = 36500): number[] {
  const parts = text
    .split(/[,;\s\u0E00-\u0EFF]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const set = new Set<number>();
  for (const p of parts) {
    const n = Math.floor(Number(p));
    if (Number.isFinite(n) && n >= 1 && n <= maxDays) {
      set.add(n);
    }
  }
  return Array.from(set).sort((a, b) => a - b).slice(0, 30);
}

function getEffectiveTodayISO(): { todayISO: string; clockRollbackDetected: boolean } {
  const systemToday = getTodayISO();
  let clockRollbackDetected = false;
  let effective = systemToday;
  try {
    const stored = window.localStorage.getItem(LAST_SEEN_DATE_KEY) || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(stored)) {
      if (systemToday < stored) {
        clockRollbackDetected = true;
        effective = stored;
      } else if (systemToday > stored) {
        window.localStorage.setItem(LAST_SEEN_DATE_KEY, systemToday);
      }
    } else {
      window.localStorage.setItem(LAST_SEEN_DATE_KEY, systemToday);
    }
  } catch {
    // ignore storage errors
  }
  return { todayISO: effective, clockRollbackDetected };
}

function getWarningAckKey(
  projectId: string,
  startDate: string,
  durationDays: number,
  warningDay: number
): string {
  return `${DISMISSED_WARN_PREFIX}${projectId}_${startDate}_${durationDays}_d${warningDay}`;
}

export function isWarningMilestoneDismissed(
  projectId: string,
  startDate: string,
  durationDays: number,
  warningDay: number
): boolean {
  try {
    return (
      window.localStorage.getItem(
        getWarningAckKey(projectId, startDate, durationDays, warningDay)
      ) === '1'
    );
  } catch {
    return false;
  }
}

export function dismissWarningMilestone(
  projectId: string,
  startDate: string,
  durationDays: number,
  warningDay: number
): void {
  try {
    window.localStorage.setItem(
      getWarningAckKey(projectId, startDate, durationDays, warningDay),
      '1'
    );
  } catch {
    // ignore storage errors
  }
}

export function readCachedSystemLicense(projectId = getCurrentProjectId()): SystemLicenseDoc | null {
  try {
    const raw = window.localStorage.getItem(`${LICENSE_CACHE_PREFIX}${projectId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SystemLicenseDoc;
    if (!parsed || typeof parsed !== 'object' || !parsed.startDate) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedSystemLicense(
  license: SystemLicenseDoc | null,
  projectId = getCurrentProjectId()
): void {
  try {
    const key = `${LICENSE_CACHE_PREFIX}${projectId}`;
    if (!license) {
      window.localStorage.removeItem(key);
      return;
    }
    const { createdAt: _c, updatedAt: _u, ...serializable } = license;
    window.localStorage.setItem(key, JSON.stringify(serializable));
  } catch {
    // ignore storage errors
  }
}

export function evaluateSystemLicense(
  license: SystemLicenseDoc | null,
  overrideTodayISO?: string
): EvaluatedLicenseState {
  const projectId = getCurrentProjectId();
  const { todayISO: effectiveToday, clockRollbackDetected } = overrideTodayISO
    ? { todayISO: overrideTodayISO, clockRollbackDetected: false }
    : getEffectiveTodayISO();

  const bundledInstallLockActive =
    BUNDLED_INSTALL_LOCK.enabled &&
    BUNDLED_INSTALL_LOCK.installCodeHash.length > 0 &&
    BUNDLED_INSTALL_LOCK.installCodeSalt.length > 0;

  if (!license) {
    const needsInstallActivation = bundledInstallLockActive;
    return {
      configured: false,
      needsInstallActivation,
      isPermanent: true,
      isExpired: false,
      mode: 'permanent',
      startDate: effectiveToday,
      expiryDate: effectiveToday,
      durationDays: 30,
      daysUsed: 0,
      daysRemaining: 30,
      warningMode: 'interval',
      warningIntervalDays: 10,
      warningMaxCount: 3,
      warningSpecificDays: [20, 25],
      warningDays: [],
      warningDates: [],
      activeWarningDay: null,
      shouldShowWarningPopup: false,
      hasCreatorPasscode: false,
      hasInstallCode: bundledInstallLockActive,
      installLockEnabled: bundledInstallLockActive,
      boundProjectId: projectId,
      contactInfo: '',
      lastRenewedNote: '',
      clockRollbackDetected,
    };
  }

  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(license.startDate)
    ? license.startDate
    : effectiveToday;
  const durationDays = Math.max(1, Math.min(36500, Math.floor(license.durationDays || 30)));
  const mode: LicenseMode = license.mode === 'trial' ? 'trial' : 'permanent';
  const warningMode: LicenseWarningMode =
    license.warningMode === 'specific_days' ? 'specific_days' : 'interval';
  const warningIntervalDays = Math.max(
    1,
    Math.min(365, Math.floor(license.warningIntervalDays || 10))
  );
  const warningMaxCount = Math.max(0, Math.min(50, Math.floor(license.warningMaxCount ?? 3)));
  const warningSpecificDays = Array.isArray(license.warningSpecificDays)
    ? license.warningSpecificDays
        .map((n) => Math.floor(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 1)
    : [];

  const expiryDate = addDaysISO(startDate, durationDays);
  const daysUsed = Math.max(0, diffCalendarDays(startDate, effectiveToday));
  const daysRemaining = mode === 'permanent' ? 99999 : Math.max(0, durationDays - daysUsed);
  const isExpired = mode === 'trial' && daysUsed >= durationDays;

  const warningDays = computeWarningDays({
    mode,
    durationDays,
    warningMode,
    warningIntervalDays,
    warningMaxCount,
    warningSpecificDays,
  });

  const warningDates: WarningSchedulePoint[] = warningDays.map((day) => {
    const date = addDaysISO(startDate, day);
    return {
      day,
      date,
      passed: daysUsed > day,
      isToday: daysUsed === day,
    };
  });

  // Trigger the latest warning milestone that has been reached (<= daysUsed) if not yet expired
  let activeWarningDay: number | null = null;
  if (!isExpired && mode === 'trial' && warningDays.length > 0) {
    const reached = warningDays.filter((d) => daysUsed >= d);
    if (reached.length > 0) {
      activeWarningDay = reached[reached.length - 1];
    }
  }

  const shouldShowWarningPopup =
    activeWarningDay !== null &&
    !isWarningMilestoneDismissed(projectId, startDate, durationDays, activeWarningDay);

  const installLockEnabled = Boolean(license.installLockEnabled || bundledInstallLockActive);
  const boundMatches = !license.boundProjectId || license.boundProjectId === projectId;
  const needsInstallActivation =
    installLockEnabled && (!license.activated || !boundMatches);

  return {
    configured: true,
    needsInstallActivation,
    isPermanent: mode === 'permanent',
    isExpired,
    mode,
    startDate,
    expiryDate,
    durationDays,
    daysUsed,
    daysRemaining,
    warningMode,
    warningIntervalDays,
    warningMaxCount,
    warningSpecificDays,
    warningDays,
    warningDates,
    activeWarningDay,
    shouldShowWarningPopup,
    hasCreatorPasscode: Boolean(license.creatorPassHash && license.creatorPassSalt),
    hasInstallCode: Boolean(
      (license.installCodeHash && license.installCodeSalt) || bundledInstallLockActive
    ),
    installLockEnabled,
    boundProjectId: license.boundProjectId || projectId,
    contactInfo: license.contactInfo || '',
    lastRenewedNote: license.lastRenewedNote || '',
    clockRollbackDetected,
  };
}

export function subscribeSystemLicense(
  onUpdate: (docData: SystemLicenseDoc | null) => void,
  onPermissionError?: () => void
): () => void {
  const projectId = getCurrentProjectId();
  const ref = doc(db, 'systemLicense', LICENSE_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        writeCachedSystemLicense(null, projectId);
        onUpdate(null);
        return;
      }
      const data = snap.data() as SystemLicenseDoc;
      writeCachedSystemLicense(data, projectId);
      onUpdate(data);
    },
    (err) => {
      const code = (err as { code?: string })?.code || '';
      if (code === 'permission-denied') {
        onPermissionError?.();
        // Fall back to cached license when rules haven't been deployed yet
        onUpdate(readCachedSystemLicense(projectId));
        return;
      }
      // Offline / transient network error -> keep cached state
      onUpdate(readCachedSystemLicense(projectId));
    }
  );
}

export interface SaveSystemLicenseInput {
  activated: boolean;
  mode: LicenseMode;
  startDate: string;
  durationDays: number;
  warningMode: LicenseWarningMode;
  warningIntervalDays: number;
  warningMaxCount: number;
  warningSpecificDays: number[];
  creatorPassHash: string;
  creatorPassSalt: string;
  installCodeHash: string;
  installCodeSalt: string;
  installLockEnabled: boolean;
  boundProjectId: string;
  contactInfo: string;
  lastRenewedNote: string;
}

export async function saveSystemLicense(
  existing: SystemLicenseDoc | null,
  input: SaveSystemLicenseInput,
  uid: string
): Promise<void> {
  const ref = doc(db, 'systemLicense', LICENSE_DOC_ID);
  const path = `systemLicense/${LICENSE_DOC_ID}`;
  const cleanSpecificDays = Array.from(
    new Set(
      (input.warningSpecificDays || [])
        .map((n) => Math.floor(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 36500)
    )
  )
    .sort((a, b) => a - b)
    .slice(0, 30);

  const payload = {
    activated: Boolean(input.activated),
    mode: input.mode === 'trial' ? 'trial' : 'permanent',
    startDate: /^\d{4}-\d{2}-\d{2}$/.test(input.startDate) ? input.startDate : getTodayISO(),
    durationDays: Math.max(1, Math.min(36500, Math.floor(Number(input.durationDays) || 30))),
    warningMode: input.warningMode === 'specific_days' ? 'specific_days' : 'interval',
    warningIntervalDays: Math.max(
      1,
      Math.min(365, Math.floor(Number(input.warningIntervalDays) || 10))
    ),
    warningMaxCount: Math.max(0, Math.min(50, Math.floor(Number(input.warningMaxCount) || 0))),
    warningSpecificDays: cleanSpecificDays,
    creatorPassHash: String(input.creatorPassHash || '').slice(0, 128),
    creatorPassSalt: String(input.creatorPassSalt || '').slice(0, 64),
    installCodeHash: String(input.installCodeHash || '').slice(0, 128),
    installCodeSalt: String(input.installCodeSalt || '').slice(0, 64),
    installLockEnabled: Boolean(input.installLockEnabled),
    boundProjectId: String(input.boundProjectId || getCurrentProjectId()).slice(0, 128),
    contactInfo: String(input.contactInfo || '').trim().slice(0, 300),
    lastRenewedNote: String(input.lastRenewedNote || '').trim().slice(0, 200),
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existing) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function verifyInstallAuthorizationCode(
  codeInput: string,
  license: SystemLicenseDoc | null
): Promise<boolean> {
  if (
    BUNDLED_INSTALL_LOCK.enabled &&
    BUNDLED_INSTALL_LOCK.installCodeHash &&
    BUNDLED_INSTALL_LOCK.installCodeSalt
  ) {
    const okBundled = await verifySecretPBKDF2(
      codeInput,
      BUNDLED_INSTALL_LOCK.installCodeSalt,
      BUNDLED_INSTALL_LOCK.installCodeHash
    );
    if (okBundled) return true;
  }
  if (license?.installCodeHash && license?.installCodeSalt) {
    return verifySecretPBKDF2(codeInput, license.installCodeSalt, license.installCodeHash);
  }
  return false;
}

export function buildInstallLockConfigJson(params: {
  enabled: boolean;
  installCodeHash: string;
  installCodeSalt: string;
  authorizedProjectId: string;
}): string {
  const payload: InstallLockConfig = {
    enabled: Boolean(params.enabled),
    installCodeHash: params.installCodeHash,
    installCodeSalt: params.installCodeSalt,
    authorizedProjectId: params.authorizedProjectId.trim(),
    updatedAt: new Date().toISOString(),
  };
  return JSON.stringify(payload, null, 2) + '\n';
}
