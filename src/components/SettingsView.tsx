import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowRightLeft,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Download,
  Edit3,
  ExternalLink,
  FileCode2,
  Globe,
  Image as ImageIcon,
  Info,
  KeyRound,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Shield,
  ShieldCheck,
  Smartphone,
  Terminal,
  Trash2,
  Unlock,
  UserCheck,
  UserMinus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import firestoreRulesRaw from '../../firestore.rules?raw';
import installModelAppBatRaw from '../../Install-Model-App-Hotel.bat?raw';
import lobbyHeroImg from '../assets/images/hotel_lobby_hero_1795515484333.jpg';
import suitePreviewImg from '../assets/images/hotel_suite_preview_1795515485368.jpg';
import {
  ALL_NAV_TABS,
  BOOTSTRAPPED_ADMIN_EMAIL,
  convertGoogleDriveImageUrl,
  DEFAULT_BUILDING_ID,
  DEFAULT_PUBLIC_HOTEL_INFO,
  EMPLOYEE_POSITIONS,
  formatMoney,
  getPositionLabel,
  getTodayISO,
  NAV_TAB_LABELS,
  normalizeNavPermissions,
  PAYMENT_METHOD_LABELS,
  resolveHotelBuildings,
  resolveRecordBuildingId,
  SYSTEM_ROLE_PRESETS,
  type AdminRecord,
  type CurrencyCode,
  type Employee,
  type EmployeeGender,
  type EmploymentType,
  type Floor,
  type HotelBuilding,
  type HotelSettings,
  type NavTab,
  type PaymentMethod,
  type PayrollRecord,
  type Room,
  type StaffMember,
  type UserProfile,
} from '../types/hotel';
import {
  deployFirestoreRulesFromBrowser,
  formatFirebaseAuthError,
} from '../lib/firebase';
import {
  approveStaffMember,
  assignFloorToBuilding,
  createEmployee,
  deleteEmployee,
  deleteUserAccountRecord,
  initializeDefaultFiveFloorHotel,
  markEmployeeResigned,
  payEmployeeSalary,
  rehireEmployee,
  replaceAdminDelegation,
  revokeStaffMember,
  setAdminDelegation,
  syncAllOperatorAccess,
  updateAdminProfile,
  updateEmployee,
  updateHotelSettings,
  updateStaffPermissions,
  updateUserDisplayName,
} from '../lib/hotelService';
import { DraggableModal } from './DraggableModal';
import { DragScrollContainer } from './DragScrollContainer';
import { FormattedNumberInput } from './FormattedNumberInput';
import { HotelQrModal } from './HotelQrModal';
import { SystemAboutPanel } from './SystemAboutPanel';
import {
  evaluateSystemLicense,
  type EvaluatedLicenseState,
  type SystemLicenseDoc,
} from '../lib/licenseService';

function PersonAvatar({
  name,
  photoUrl,
  sizeClass = 'w-9 h-9',
}: {
  name: string;
  photoUrl?: string;
  sizeClass?: string;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [photoUrl]);

  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';
  const resolvedUrl = photoUrl ? convertGoogleDriveImageUrl(photoUrl) : '';

  if (resolvedUrl && !broken) {
    return (
      <img
        src={resolvedUrl}
        alt={name}
        onError={() => setBroken(true)}
        className={`${sizeClass} rounded-full object-cover border border-teal-200 bg-slate-100 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-gradient-to-br from-teal-100 to-emerald-100 border border-teal-200 text-teal-900 font-bold text-xs flex items-center justify-center shrink-0`}
    >
      {initial}
    </div>
  );
}

async function resizeImageToDataUrl(
  file: File,
  maxDim = 180,
  quality = 0.78,
  maxChars = 145000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ບໍ່ສາມາດອ່ານໄຟລ໌ຮູບໄດ້'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ໄຟລ໌ບໍ່ແມ່ນຮູບພາບທີ່ຖືກຕ້ອງ'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas error'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let q = quality;
        let dataUrl = canvas.toDataURL('image/jpeg', q);
        while (dataUrl.length > maxChars && q > 0.35) {
          q = Math.max(0.35, q - 0.12);
          dataUrl = canvas.toDataURL('image/jpeg', q);
        }
        if (dataUrl.length > maxChars) {
          reject(new Error('ຮູບມີຂະໜາດໃຫຍ່ເກີນໄປ ກະລຸນາເລືອກຮູບທີ່ນ້ອຍລົງ ຫຼື ໃສ່ລິ້ງ Google Drive'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

type SettingsSubTab = 'hotel' | 'hr' | 'payroll' | 'permissions' | 'about';

interface SettingsViewProps {
  settings: HotelSettings | null;
  allFloors?: Floor[];
  allRooms?: Room[];
  employees?: Employee[];
  payrollRecords?: PayrollRecord[];
  usersList: UserProfile[];
  staffList: StaffMember[];
  adminsList?: AdminRecord[];
  selfAdminRecord?: AdminRecord | null;
  floorsCount: number;
  currency?: CurrencyCode;
  isAdmin: boolean;
  isOwner?: boolean;
  uid: string;
  userName?: string;
  staffUids: string[];
  licenseDoc?: SystemLicenseDoc | null;
  evaluatedLicense?: EvaluatedLicenseState;
  licensePermissionBlocked?: boolean;
  initialSubTab?: SettingsSubTab;
  initialSubTabNonce?: number;
  onPreviewLicenseWarning?: () => void;
}

export function SettingsView({
  settings,
  allFloors = [],
  allRooms = [],
  employees = [],
  payrollRecords = [],
  usersList,
  staffList,
  adminsList = [],
  selfAdminRecord = null,
  floorsCount,
  currency: propCurrency,
  isAdmin,
  isOwner = false,
  uid,
  userName = 'Admin',
  staffUids,
  licenseDoc = null,
  evaluatedLicense,
  licensePermissionBlocked = false,
  initialSubTab,
  initialSubTabNonce = 0,
  onPreviewLicenseWarning,
}: SettingsViewProps) {
  const resolvedEvaluatedLicense = useMemo(
    () => evaluatedLicense ?? evaluateSystemLicense(licenseDoc),
    [evaluatedLicense, licenseDoc]
  );
  const [subTab, setSubTab] = useState<SettingsSubTab>(() =>
    initialSubTab ?? (resolvedEvaluatedLicense.isExpired ? 'about' : 'hotel')
  );

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, initialSubTabNonce]);

  // Hotel Info & Meal Prices State
  const [hotelName, setHotelName] = useState(settings?.hotelName ?? 'ໂຮງແຮມ ຖາວອນ ແກລນ');
  const [address, setAddress] = useState(
    settings?.address ?? 'ທາງຂຶ້ນຫ້ອງວ່າການ, ບ້ານດອນໄຊ, ເມືອງໄຊ, ແຂວງອຸດົມໄຊ'
  );
  const [phone, setPhone] = useState(settings?.phone ?? '020 22248543');
  const [email, setEmail] = useState(settings?.email ?? DEFAULT_PUBLIC_HOTEL_INFO.email);
  const [currency, setCurrency] = useState<CurrencyCode>(
    settings?.currency ?? propCurrency ?? 'LAK'
  );
  const [checkInTime, setCheckInTime] = useState(settings?.checkInTime ?? '08:00');
  const [checkOutTime, setCheckOutTime] = useState(settings?.checkOutTime ?? '12:00');
  const [heroTitle, setHeroTitle] = useState(
    settings?.heroTitle ?? DEFAULT_PUBLIC_HOTEL_INFO.heroTitle ?? ''
  );
  const [heroSubtitle, setHeroSubtitle] = useState(
    settings?.heroSubtitle ?? DEFAULT_PUBLIC_HOTEL_INFO.heroSubtitle ?? ''
  );
  const [heroImageUrl, setHeroImageUrl] = useState(settings?.heroImageUrl ?? '');
  const [aboutTitle, setAboutTitle] = useState(
    settings?.aboutTitle ?? DEFAULT_PUBLIC_HOTEL_INFO.aboutTitle ?? ''
  );
  const [aboutDescription, setAboutDescription] = useState(
    settings?.aboutDescription ?? DEFAULT_PUBLIC_HOTEL_INFO.aboutDescription ?? ''
  );
  const [aboutImageUrl, setAboutImageUrl] = useState(settings?.aboutImageUrl ?? '');
  const [aboutHighlights, setAboutHighlights] = useState<string[]>(
    settings?.aboutHighlights && settings.aboutHighlights.length > 0
      ? settings.aboutHighlights
      : [...(DEFAULT_PUBLIC_HOTEL_INFO.aboutHighlights ?? [])]
  );
  const [webSaving, setWebSaving] = useState(false);
  const [webSavedNotice, setWebSavedNotice] = useState(false);
  const [webImgError, setWebImgError] = useState<string | null>(null);
  const heroPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const aboutPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [positionSalaries, setPositionSalaries] = useState<Record<string, number>>(() => {
    const base: Record<string, number> = {};
    for (const pos of EMPLOYEE_POSITIONS) {
      base[pos.code] = settings?.positionSalaries?.[pos.code] ?? pos.defaultSalary;
    }
    return base;
  });

  useEffect(() => {
    if (!settings) return;
    setHotelName(settings.hotelName);
    setAddress(settings.address);
    setPhone(settings.phone);
    setEmail(settings.email || DEFAULT_PUBLIC_HOTEL_INFO.email);
    setCurrency(settings.currency);
    setCheckInTime(settings.checkInTime);
    setCheckOutTime(settings.checkOutTime);
    setHeroTitle(settings.heroTitle || DEFAULT_PUBLIC_HOTEL_INFO.heroTitle || '');
    setHeroSubtitle(settings.heroSubtitle || DEFAULT_PUBLIC_HOTEL_INFO.heroSubtitle || '');
    setHeroImageUrl(settings.heroImageUrl ?? '');
    setAboutTitle(settings.aboutTitle || DEFAULT_PUBLIC_HOTEL_INFO.aboutTitle || '');
    setAboutDescription(
      settings.aboutDescription || DEFAULT_PUBLIC_HOTEL_INFO.aboutDescription || ''
    );
    setAboutImageUrl(settings.aboutImageUrl ?? '');
    setAboutHighlights(
      settings.aboutHighlights && settings.aboutHighlights.length > 0
        ? settings.aboutHighlights
        : [...(DEFAULT_PUBLIC_HOTEL_INFO.aboutHighlights ?? [])]
    );
    const nextSal: Record<string, number> = {};
    for (const pos of EMPLOYEE_POSITIONS) {
      nextSal[pos.code] = settings.positionSalaries?.[pos.code] ?? pos.defaultSalary;
    }
    setPositionSalaries(nextSal);
    setBuildingsDraft(resolveHotelBuildings(settings));
  }, [settings]);

  const [buildingsDraft, setBuildingsDraft] = useState<HotelBuilding[]>(() =>
    resolveHotelBuildings(settings)
  );
  const [buildingsSaving, setBuildingsSaving] = useState(false);
  const [buildingsSavedNotice, setBuildingsSavedNotice] = useState(false);
  const [floorBuildingBusyId, setFloorBuildingBusyId] = useState<string | null>(null);
  const [floorBuildingNotice, setFloorBuildingNotice] = useState<string | null>(null);

  const configuredBuildings = useMemo(() => resolveHotelBuildings(settings), [settings]);
  const activeBuildingsList = useMemo(
    () => configuredBuildings.filter((b) => b.active !== false),
    [configuredBuildings]
  );

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [salarySaving, setSalarySaving] = useState(false);
  const [salarySavedNotice, setSalarySavedNotice] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [rulesCopyStatus, setRulesCopyStatus] = useState<'rules' | 'cli' | null>(null);
  const [showRulesPreview, setShowRulesPreview] = useState(false);
  const [autoDeployingRules, setAutoDeployingRules] = useState(false);
  const [autoDeployResult, setAutoDeployResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [showOwnerQrModal, setShowOwnerQrModal] = useState(false);
  const [ownerLinkCopied, setOwnerLinkCopied] = useState(false);

  // Collapsible + Optional Password Protection for Firebase & Deploy Panel
  const FB_LOCK_ENABLED_KEY = 'model_app_hotel_fb_tools_lock_enabled';
  const FB_LOCK_PIN_KEY = 'model_app_hotel_fb_tools_lock_pin';
  const [fbPanelOpen, setFbPanelOpen] = useState(false);
  const [fbLockEnabled, setFbLockEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(FB_LOCK_ENABLED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [fbSavedPin, setFbSavedPin] = useState<string>(() => {
    try {
      return window.localStorage.getItem(FB_LOCK_PIN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [showFbUnlockPrompt, setShowFbUnlockPrompt] = useState(false);
  const [fbPinAttempt, setFbPinAttempt] = useState('');
  const [fbPinError, setFbPinError] = useState<string | null>(null);
  const [fbNewPinInput, setFbNewPinInput] = useState('');
  const [fbLockNotice, setFbLockNotice] = useState<string | null>(null);

  const ownerPortalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?app=owner` : '/?app=owner';

  async function handleCopyOwnerPortalLink() {
    try {
      await navigator.clipboard.writeText(ownerPortalUrl);
      setOwnerLinkCopied(true);
      setTimeout(() => setOwnerLinkCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  function handleToggleFbPanel() {
    setFbLockNotice(null);
    if (fbPanelOpen) {
      setFbPanelOpen(false);
      setShowFbUnlockPrompt(false);
      setFbPinAttempt('');
      setFbPinError(null);
      return;
    }
    if (fbLockEnabled && fbSavedPin.length > 0) {
      setShowFbUnlockPrompt((prev) => !prev);
      setFbPinAttempt('');
      setFbPinError(null);
      return;
    }
    setFbPanelOpen(true);
  }

  function handleUnlockFbPanel(e: React.FormEvent) {
    e.preventDefault();
    if (fbPinAttempt.trim() === fbSavedPin) {
      setFbPanelOpen(true);
      setShowFbUnlockPrompt(false);
      setFbPinAttempt('');
      setFbPinError(null);
    } else {
      setFbPinError('ລະຫັດຜ່ານບໍ່ຖືກຕ້ອງ ກະລຸນາລອງໃໝ່');
    }
  }

  function handleSaveFbLockSetting(enable: boolean, pinVal: string) {
    const cleanPin = pinVal.trim();
    if (enable && cleanPin.length < 4) {
      setFbLockNotice('ກະລຸນາຕັ້ງລະຫັດຜ່ານຢ່າງໜ້ອຍ 4 ຕົວອັກສອນ ຫຼື ຕົວເລກ');
      return;
    }
    try {
      window.localStorage.setItem(FB_LOCK_ENABLED_KEY, enable ? 'true' : 'false');
      if (enable) {
        window.localStorage.setItem(FB_LOCK_PIN_KEY, cleanPin);
        setFbSavedPin(cleanPin);
      }
    } catch {
      // ignore storage errors
    }
    setFbLockEnabled(enable);
    setFbNewPinInput('');
    setFbLockNotice(
      enable
        ? 'ເປີດໃຊ້ງານລະຫັດຜ່ານປ້ອງກັນເມນູ Firebase & Deploy ແລ້ວ'
        : 'ປິດການລັອກລະຫັດຜ່ານແລ້ວ (ສາມາດກົດເປີດເມນູໄດ້ທັນທີ)'
    );
  }

  const firebaseProjectId = firebaseAppletConfig.projectId || 'model-apps-all-hotel';
  const firebaseDatabaseId = firebaseAppletConfig.firestoreDatabaseId || '(default)';
  const rulesDeployCliCommand = `npx firebase-tools deploy --only firestore:rules --project ${firebaseProjectId}`;

  async function handleAutoDeployRulesInBrowser() {
    setAutoDeployingRules(true);
    setAutoDeployResult(null);
    try {
      const res = await deployFirestoreRulesFromBrowser(
        firebaseProjectId,
        firestoreRulesRaw,
        firebaseDatabaseId
      );
      const shortId = res.rulesetName.split('/').pop() || res.rulesetName;
      setAutoDeployResult({
        ok: true,
        message: `Deploy firestore.rules ຂຶ້ນ ${firebaseProjectId} ສຳເລັດແລ້ວ! (${shortId}${res.deployedByEmail ? ` · ໂດຍ ${res.deployedByEmail}` : ''}) — ລະບົບພ້ອມໃຊ້ງານທັນທີ.`,
      });
    } catch (err) {
      setAutoDeployResult({
        ok: false,
        message: formatFirebaseAuthError(err),
      });
    } finally {
      setAutoDeployingRules(false);
    }
  }

  function downloadScriptFile(filename: string, content: string) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handleDownloadRulesBat() {
    const normalizedRules = firestoreRulesRaw.replace(/\r?\n/g, '\r\n');
    const batLines = [
      '@echo off',
      'chcp 65001 >nul',
      `title Deploy Firestore Rules - Model App Hotel (${firebaseProjectId})`,
      `set "PROJECT_ID=${firebaseProjectId}"`,
      'set "SCRIPT_FILE=%~f0"',
      'if exist "%ProgramFiles%\\nodejs\\node.exe" set "PATH=%ProgramFiles%\\nodejs;%APPDATA%\\npm;%PATH%"',
      'if exist "%ProgramFiles(x86)%\\nodejs\\node.exe" set "PATH=%ProgramFiles(x86)%\\nodejs;%APPDATA%\\npm;%PATH%"',
      'if exist "%LocalAppData%\\Programs\\nodejs\\node.exe" set "PATH=%LocalAppData%\\Programs\\nodejs;%APPDATA%\\npm;%PATH%"',
      'where node >nul 2>nul',
      'if errorlevel 1 (',
      '  echo [!] Node.js was not found. Please install Node.js LTS from https://nodejs.org/',
      '  pause',
      '  exit /b 1',
      ')',
      'set "WORK_DIR=%TEMP%\\model_app_hotel_rules_deploy"',
      'if not exist "%WORK_DIR%" mkdir "%WORK_DIR%"',
      'powershell -NoProfile -ExecutionPolicy Bypass -Command ^',
      '  "$all = [System.IO.File]::ReadAllText($env:SCRIPT_FILE, [System.Text.Encoding]::UTF8); $parts = $all -split \'::___RULES_START___\\r?\\n\', 2; if ($parts.Length -lt 2) { exit 1 }; $utf8NoBom = New-Object System.Text.UTF8Encoding($false); [System.IO.File]::WriteAllText((Join-Path $env:WORK_DIR \'firestore.rules\'), $parts[1], $utf8NoBom)"',
      'if errorlevel 1 (',
      '  echo [!] Could not extract firestore.rules from this script.',
      '  pause',
      '  exit /b 1',
      ')',
      '> "%WORK_DIR%\\firebase.json" echo {"firestore":{"rules":"firestore.rules"}}',
      'echo ==============================================================',
      'echo   Deploying firestore.rules to %PROJECT_ID%',
      `echo   Owner Admin: ${BOOTSTRAPPED_ADMIN_EMAIL}`,
      'echo ==============================================================',
      'pushd "%WORK_DIR%"',
      'call npx -y firebase-tools deploy --only firestore:rules --project "%PROJECT_ID%"',
      'if errorlevel 1 (',
      '  echo.',
      `  echo [!] Switching Firebase CLI session — please sign in with ${BOOTSTRAPPED_ADMIN_EMAIL}`,
      '  call npx -y firebase-tools logout >nul 2>nul',
      '  call npx -y firebase-tools login --reauth',
      '  call npx -y firebase-tools deploy --only firestore:rules --project "%PROJECT_ID%"',
      '  if errorlevel 1 (',
      '    popd',
      '    echo.',
      `    echo [!] Deploy failed. Verify you signed in as ${BOOTSTRAPPED_ADMIN_EMAIL} with access to %PROJECT_ID%.`,
      '    pause',
      '    exit /b 1',
      '  )',
      ')',
      'popd',
      'echo.',
      'echo [OK] Successfully deployed firestore.rules to %PROJECT_ID%!',
      'pause',
      'exit /b 0',
      '::___RULES_START___',
    ];
    downloadScriptFile(
      'Deploy-Firestore-Rules-Model-App-Hotel.bat',
      `${batLines.join('\r\n')}\r\n${normalizedRules}`
    );
  }

  function handleDownloadRulesCommand() {
    const normalizedRules = firestoreRulesRaw.replace(/\r\n/g, '\n');
    const shLines = [
      '#!/bin/bash',
      'set -e',
      `PROJECT_ID="${firebaseProjectId}"`,
      'WORK_DIR="$(mktemp -d)"',
      'trap \'rm -rf "$WORK_DIR"\' EXIT',
      'cat << \'EOF_FIRESTORE_RULES\' > "$WORK_DIR/firestore.rules"',
      normalizedRules.trimEnd(),
      'EOF_FIRESTORE_RULES',
      'echo \'{"firestore":{"rules":"firestore.rules"}}\' > "$WORK_DIR/firebase.json"',
      'cd "$WORK_DIR"',
      'echo "Deploying firestore.rules to $PROJECT_ID..."',
      'if ! npx -y firebase-tools deploy --only firestore:rules --project "$PROJECT_ID"; then',
      `  echo "Switching Firebase CLI session — please login with ${BOOTSTRAPPED_ADMIN_EMAIL}..."`,
      '  npx -y firebase-tools logout >/dev/null 2>&1 || true',
      '  npx -y firebase-tools login --reauth',
      '  npx -y firebase-tools deploy --only firestore:rules --project "$PROJECT_ID"',
      'fi',
      'echo "Done! Successfully deployed firestore.rules to $PROJECT_ID. Press Enter to close..."',
      'read -r _',
    ];
    downloadScriptFile('Deploy-Firestore-Rules-Model-App-Hotel.command', `${shLines.join('\n')}\n`);
  }

  function handleDownloadComputerInstaller() {
    downloadScriptFile(
      'Install-Model-App-Hotel.bat',
      installModelAppBatRaw.replace(/\r?\n/g, '\r\n')
    );
  }

  async function handleCopyRulesContent(text: string, kind: 'rules' | 'cli') {
    try {
      await navigator.clipboard.writeText(text);
      setRulesCopyStatus(kind);
      setTimeout(() => {
        setRulesCopyStatus((prev) => (prev === kind ? null : prev));
      }, 2500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  }

  // HR Registry State
  const today = getTodayISO();
  const [hrViewMode, setHrViewMode] = useState<'active' | 'resigned'>('active');
  const [hrSearch, setHrSearch] = useState('');
  const [hrPosFilter, setHrPosFilter] = useState<string>('all');
  const [showEmpModal, setShowEmpModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [empFullName, setEmpFullName] = useState('');
  const [empPosCode, setEmpPosCode] = useState('counter');
  const [empGender, setEmpGender] = useState<EmployeeGender>('female');
  const [empPhone, setEmpPhone] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empStartDate, setEmpStartDate] = useState(today);
  const [empType, setEmpType] = useState<EmploymentType>('new');
  const [empSalary, setEmpSalary] = useState(2800000);
  const [empPhotoUrl, setEmpPhotoUrl] = useState('');
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [empNotes, setEmpNotes] = useState('');
  const [empBusy, setEmpBusy] = useState(false);

  // Resign Modal State
  const [resignTarget, setResignTarget] = useState<Employee | null>(null);
  const [resignDate, setResignDate] = useState(today);
  const [resignReason, setResignReason] = useState('');
  const [confirmDeleteEmpId, setConfirmDeleteEmpId] = useState<string | null>(null);

  // Payroll State
  const [payrollMonth, setPayrollMonth] = useState(today.slice(0, 7));
  const [payModalEmp, setPayModalEmp] = useState<Employee | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payDate, setPayDate] = useState(today);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank_transfer');
  const [payVerifier, setPayVerifier] = useState(userName);
  const [payNotes, setPayNotes] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [payrollHistoryFilterMonth, setPayrollHistoryFilterMonth] = useState<string>('all');

  // Permissions Matrix State
  const [staffBusyUid, setStaffBusyUid] = useState<string | null>(null);
  const [permDrafts, setPermDrafts] = useState<
    Record<string, { position: string; permissions: NavTab[]; assignedBuildingId: string }>
  >({});
  const [permSavedUid, setPermSavedUid] = useState<string | null>(null);
  const [syncingAllAccess, setSyncingAllAccess] = useState(false);
  const [syncAccessNotice, setSyncAccessNotice] = useState<string | null>(null);
  const [permActionError, setPermActionError] = useState<string | null>(null);

  const [adminFormModal, setAdminFormModal] = useState<{
    mode: 'promote' | 'edit';
    targetUid: string;
    email: string;
    displayName: string;
    roleLabel: string;
    displayAsOwner: boolean;
  } | null>(null);
  const [adminFormBusy, setAdminFormBusy] = useState(false);

  const [swapAdminModal, setSwapAdminModal] = useState<{
    oldAdminUid: string;
    oldAdminName: string;
    oldAdminEmail: string;
  } | null>(null);
  const [swapTargetUid, setSwapTargetUid] = useState('');
  const [swapDisplayName, setSwapDisplayName] = useState('');
  const [swapRoleLabel, setSwapRoleLabel] = useState('ເຈົ້າຂອງໂຮງແຮມ');
  const [swapDisplayAsOwner, setSwapDisplayAsOwner] = useState(true);
  const [swapRemoveOldUser, setSwapRemoveOldUser] = useState(false);
  const [swapBusy, setSwapBusy] = useState(false);

  const [editUserModal, setEditUserModal] = useState<{
    uid: string;
    email: string;
    displayName: string;
  } | null>(null);
  const [editUserBusy, setEditUserBusy] = useState(false);

  const [confirmDeleteUserUid, setConfirmDeleteUserUid] = useState<string | null>(null);
  const [confirmAdminActionUid, setConfirmAdminActionUid] = useState<string | null>(null);

  const activeCurrency = currency || propCurrency || 'LAK';

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status === 'active')
        .sort((a, b) => a.positionCode.localeCompare(b.positionCode) || a.fullName.localeCompare(b.fullName)),
    [employees]
  );

  const resignedEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status === 'resigned')
        .sort((a, b) => (b.resignedDate || '').localeCompare(a.resignedDate || '')),
    [employees]
  );

  const hrStats = useMemo(() => {
    const female = activeEmployees.filter((e) => e.gender === 'female').length;
    const male = activeEmployees.filter((e) => e.gender === 'male').length;
    const newStaff = activeEmployees.filter((e) => e.employmentType === 'new').length;
    const existingStaff = activeEmployees.filter((e) => e.employmentType === 'existing').length;
    const totalMonthlyPayroll = activeEmployees.reduce((sum, e) => sum + (e.monthlySalary || 0), 0);
    return {
      activeCount: activeEmployees.length,
      resignedCount: resignedEmployees.length,
      female,
      male,
      newStaff,
      existingStaff,
      totalMonthlyPayroll,
    };
  }, [activeEmployees, resignedEmployees]);

  const positionHeadcounts = useMemo(() => {
    return EMPLOYEE_POSITIONS.map((pos) => {
      const list = activeEmployees.filter((e) => e.positionCode === pos.code);
      return {
        ...pos,
        count: list.length,
        female: list.filter((e) => e.gender === 'female').length,
        male: list.filter((e) => e.gender === 'male').length,
        configuredSalary: positionSalaries[pos.code] ?? pos.defaultSalary,
      };
    });
  }, [activeEmployees, positionSalaries]);

  const filteredHrEmployees = useMemo(() => {
    const base = hrViewMode === 'active' ? activeEmployees : resignedEmployees;
    const q = hrSearch.trim().toLowerCase();
    return base.filter((emp) => {
      if (hrPosFilter !== 'all' && emp.positionCode !== hrPosFilter) return false;
      if (!q) return true;
      return (
        emp.fullName.toLowerCase().includes(q) ||
        emp.phone.toLowerCase().includes(q) ||
        emp.positionLabel.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q)
      );
    });
  }, [hrViewMode, activeEmployees, resignedEmployees, hrSearch, hrPosFilter]);

  const paidByEmpForMonth = useMemo(() => {
    const map = new Map<string, PayrollRecord>();
    for (const rec of payrollRecords) {
      if (rec.monthKey === payrollMonth && !map.has(rec.employeeId)) {
        map.set(rec.employeeId, rec);
      }
    }
    return map;
  }, [payrollRecords, payrollMonth]);

  const sortedPayrollHistory = useMemo(() => {
    return payrollRecords
      .filter((r) => payrollHistoryFilterMonth === 'all' || r.monthKey === payrollHistoryFilterMonth)
      .sort((a, b) => (b.paidDate || '').localeCompare(a.paidDate || ''));
  }, [payrollRecords, payrollHistoryFilterMonth]);

  const payrollMonthTotalPaid = useMemo(
    () =>
      payrollRecords
        .filter((r) => r.monthKey === payrollMonth)
        .reduce((sum, r) => sum + (r.amount || 0), 0),
    [payrollRecords, payrollMonth]
  );

  function getSalaryForPosition(code: string): number {
    if (positionSalaries[code] !== undefined) return positionSalaries[code];
    return EMPLOYEE_POSITIONS.find((p) => p.code === code)?.defaultSalary ?? 2200000;
  }

  function openAddEmployeeModal(presetPosCode = 'counter') {
    setEditingEmp(null);
    setEmpFullName('');
    setEmpPosCode(presetPosCode);
    setEmpGender('female');
    setEmpPhone('');
    setEmpEmail('');
    setEmpStartDate(today);
    setEmpType('new');
    setEmpSalary(getSalaryForPosition(presetPosCode));
    setEmpPhotoUrl('');
    setPhotoError(null);
    setEmpNotes('');
    setShowEmpModal(true);
  }

  function openEditEmployeeModal(emp: Employee) {
    setEditingEmp(emp);
    setEmpFullName(emp.fullName);
    setEmpPosCode(emp.positionCode);
    setEmpGender(emp.gender);
    setEmpPhone(emp.phone);
    setEmpEmail(emp.email);
    setEmpStartDate(emp.startDate || today);
    setEmpType(emp.employmentType);
    setEmpSalary(emp.monthlySalary);
    setEmpPhotoUrl(emp.photoUrl || '');
    setPhotoError(null);
    setEmpNotes(emp.notes);
    setShowEmpModal(true);
  }

  function openPaySalaryModal(emp: Employee) {
    setPayModalEmp(emp);
    setPayAmount(emp.monthlySalary || getSalaryForPosition(emp.positionCode));
    setPayDate(today);
    setPayMethod('bank_transfer');
    setPayVerifier(userName || 'Admin');
    setPayNotes('');
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      await updateHotelSettings(
        {
          hotelName,
          address,
          phone,
          email,
          currency,
          checkInTime,
          checkOutTime,
          heroTitle,
          heroSubtitle,
          heroImageUrl: heroImageUrl ? convertGoogleDriveImageUrl(heroImageUrl) : '',
          aboutTitle,
          aboutDescription,
          aboutImageUrl: aboutImageUrl ? convertGoogleDriveImageUrl(aboutImageUrl) : '',
          aboutHighlights: aboutHighlights.map((h) => h.trim()).filter(Boolean),
        },
        uid,
        staffUids
      );
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveBuildings(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setBuildingsSaving(true);
    setBuildingsSavedNotice(false);
    try {
      const cleaned = buildingsDraft
        .map((b, idx) => ({
          id: b.id.trim() || `bldg_${idx + 1}`,
          name: b.name.trim() || `ຫຼັງທີ ${idx + 1}`,
          code: b.code.trim() || `B${idx + 1}`,
          counterLabel: (b.counterLabel || `ເຄົາເຕີ ${idx + 1}`).trim(),
          active: b.active !== false,
        }))
        .slice(0, 10);
      await updateHotelSettings({ buildings: cleaned }, uid, staffUids);
      setBuildingsSavedNotice(true);
      setTimeout(() => setBuildingsSavedNotice(false), 3000);
    } finally {
      setBuildingsSaving(false);
    }
  }

  async function handleReassignFloorBuilding(floor: Floor, nextBuildingId: string) {
    if (!isAdmin) return;
    setFloorBuildingBusyId(floor.id);
    setFloorBuildingNotice(null);
    try {
      const floorRooms = allRooms.filter((r) => r.floorId === floor.id);
      await assignFloorToBuilding(floor.id, nextBuildingId, floorRooms);
      const bName =
        configuredBuildings.find((b) => b.id === nextBuildingId)?.name || nextBuildingId;
      setFloorBuildingNotice(
        `ຍ້າຍ "${floor.name}" (${floorRooms.length} ຫ້ອງ) ໄປ "${bName}" ສຳເລັດແລ້ວ`
      );
      setTimeout(() => setFloorBuildingNotice(null), 3500);
    } finally {
      setFloorBuildingBusyId(null);
    }
  }

  async function handleSaveWebsiteContent(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setWebSaving(true);
    setWebSavedNotice(false);
    setWebImgError(null);
    try {
      await updateHotelSettings(
        {
          heroTitle,
          heroSubtitle,
          heroImageUrl: heroImageUrl ? convertGoogleDriveImageUrl(heroImageUrl) : '',
          aboutTitle,
          aboutDescription,
          aboutImageUrl: aboutImageUrl ? convertGoogleDriveImageUrl(aboutImageUrl) : '',
          aboutHighlights: aboutHighlights.map((h) => h.trim()).filter(Boolean),
        },
        uid,
        staffUids
      );
      setWebSavedNotice(true);
      setTimeout(() => setWebSavedNotice(false), 3000);
    } finally {
      setWebSaving(false);
    }
  }

  async function handleSavePositionSalaries(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setSalarySaving(true);
    setSalarySavedNotice(false);
    try {
      await updateHotelSettings({ positionSalaries }, uid, staffUids);
      setSalarySavedNotice(true);
      setTimeout(() => setSalarySavedNotice(false), 3000);
    } finally {
      setSalarySaving(false);
    }
  }

  async function handleSaveEmployee(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !empFullName.trim()) return;
    setEmpBusy(true);
    try {
      const posLabel = getPositionLabel(empPosCode);
      const resolvedPhoto = empPhotoUrl ? convertGoogleDriveImageUrl(empPhotoUrl) : '';
      if (editingEmp) {
        await updateEmployee(editingEmp.id, {
          fullName: empFullName,
          positionCode: empPosCode,
          positionLabel: posLabel,
          gender: empGender,
          phone: empPhone,
          email: empEmail,
          startDate: empStartDate,
          employmentType: empType,
          monthlySalary: empSalary,
          photoUrl: resolvedPhoto,
          notes: empNotes,
        });
      } else {
        await createEmployee({
          fullName: empFullName,
          positionCode: empPosCode,
          positionLabel: posLabel,
          gender: empGender,
          phone: empPhone,
          email: empEmail,
          startDate: empStartDate,
          employmentType: empType,
          monthlySalary: empSalary,
          photoUrl: resolvedPhoto,
          notes: empNotes,
          uid,
          staffUids,
        });
      }
      setShowEmpModal(false);
    } finally {
      setEmpBusy(false);
    }
  }

  async function handleConfirmResign(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !resignTarget) return;
    setEmpBusy(true);
    try {
      await markEmployeeResigned({
        employeeId: resignTarget.id,
        resignedDate: resignDate,
        resignReason: resignReason || 'ລາອອກ / ສິ້ນສຸດສັນຍາ',
      });
      setResignTarget(null);
      setResignReason('');
    } finally {
      setEmpBusy(false);
    }
  }

  async function handleConfirmPaySalary(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !payModalEmp || payAmount <= 0) return;
    setPayBusy(true);
    try {
      await payEmployeeSalary({
        employee: payModalEmp,
        monthKey: payrollMonth,
        amount: payAmount,
        paidDate: payDate,
        paymentMethod: payMethod,
        verifiedByUid: uid,
        verifiedByName: payVerifier || userName || 'Admin',
        notes: payNotes,
        staffUids,
      });
      setPayModalEmp(null);
    } finally {
      setPayBusy(false);
    }
  }

  function getUserPermDraft(u: UserProfile): {
    position: string;
    permissions: NavTab[];
    assignedBuildingId: string;
  } {
    if (permDrafts[u.uid]) return permDrafts[u.uid];
    const staffDoc = staffList.find((s) => s.uid === u.uid);
    const position = staffDoc?.position || u.position || 'counter';
    const assignedBuildingId = staffDoc?.assignedBuildingId || u.assignedBuildingId || 'all';
    const presetPerms =
      SYSTEM_ROLE_PRESETS.find((p) => p.code === position)?.defaultPermissions ??
      EMPLOYEE_POSITIONS.find((p) => p.code === position)?.defaultPermissions ??
      ALL_NAV_TABS;
    const rawPermissions =
      staffDoc?.permissions && staffDoc.permissions.length > 0
        ? staffDoc.permissions
        : u.permissions && u.permissions.length > 0
        ? u.permissions
        : presetPerms;
    const normalized = normalizeNavPermissions(rawPermissions);
    const permissions = normalized.length > 0 ? normalized : presetPerms;
    return { position, permissions, assignedBuildingId };
  }

  async function handleManualSyncAllAccess() {
    if (!isAdmin) return;
    setSyncingAllAccess(true);
    setSyncAccessNotice(null);
    setPermActionError(null);
    try {
      const res = await syncAllOperatorAccess({
        currentStaffList: staffList,
        currentAdminsList: adminsList,
      });
      setSyncAccessNotice(
        res.failedCount > 0
          ? `ຊິ້ງຂໍ້ມູນສຳເລັດ ${res.updatedCount} ລາຍການ (ຂ້າມ ${res.failedCount})`
          : `ຊິ້ງສິດຂໍ້ມູນໃຫ້ພະນັກງານທຸກຄົນສຳເລັດ (${res.updatedCount} ລາຍການ)`
      );
      setTimeout(() => setSyncAccessNotice(null), 5000);
    } catch (err) {
      setPermActionError(err instanceof Error ? err.message : 'ບໍ່ສາມາດຊິ້ງຂໍ້ມູນໄດ້');
    } finally {
      setSyncingAllAccess(false);
    }
  }

  const delegatedAdmins = useMemo(() => {
    const map = new Map<string, AdminRecord>();
    for (const a of adminsList) {
      if (a.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) continue;
      map.set(a.uid, a);
    }
    for (const u of usersList) {
      if (
        u.role === 'admin' &&
        u.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
        !map.has(u.uid)
      ) {
        map.set(u.uid, {
          id: u.uid,
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
          roleLabel: 'ເຈົ້າຂອງໂຮງແຮມ',
          displayAsOwner: true,
        });
      }
    }
    return Array.from(map.values());
  }, [adminsList, usersList]);

  const visibleUsersList = useMemo(() => {
    if (isOwner) return usersList;
    return usersList.filter(
      (u) =>
        u.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
        u.role !== 'admin' &&
        u.uid !== uid
    );
  }, [isOwner, usersList, uid]);

  const swapCandidates = useMemo(() => {
    return usersList.filter(
      (u) =>
        u.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
        u.uid !== uid &&
        u.uid !== swapAdminModal?.oldAdminUid
    );
  }, [usersList, uid, swapAdminModal]);

  function openPromoteAdminModal(u: UserProfile) {
    setPermActionError(null);
    setAdminFormModal({
      mode: 'promote',
      targetUid: u.uid,
      email: u.email,
      displayName: u.displayName || '',
      roleLabel: 'ເຈົ້າຂອງໂຮງແຮມ',
      displayAsOwner: true,
    });
  }

  function openEditAdminModal(admin: AdminRecord) {
    setPermActionError(null);
    const displayAsOwner = admin.displayAsOwner !== false;
    setAdminFormModal({
      mode: 'edit',
      targetUid: admin.uid,
      email: admin.email,
      displayName: admin.displayName || usersList.find((u) => u.uid === admin.uid)?.displayName || '',
      roleLabel: admin.roleLabel || (displayAsOwner ? 'ເຈົ້າຂອງໂຮງແຮມ' : 'ຜູ້ບໍລິຫານ (Admin)'),
      displayAsOwner,
    });
  }

  function openSwapAdminModal(admin: AdminRecord) {
    setPermActionError(null);
    const candidates = usersList.filter(
      (u) =>
        u.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
        u.uid !== uid &&
        u.uid !== admin.uid
    );
    const first = candidates[0];
    setSwapAdminModal({
      oldAdminUid: admin.uid,
      oldAdminName: admin.displayName || admin.email,
      oldAdminEmail: admin.email,
    });
    setSwapTargetUid(first?.uid ?? '');
    setSwapDisplayName(first?.displayName ?? '');
    setSwapRoleLabel('ເຈົ້າຂອງໂຮງແຮມ');
    setSwapDisplayAsOwner(true);
    setSwapRemoveOldUser(false);
  }

  async function handleSubmitAdminForm(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner || !adminFormModal) return;
    setAdminFormBusy(true);
    setPermActionError(null);
    try {
      if (adminFormModal.mode === 'promote') {
        await setAdminDelegation({
          targetUid: adminFormModal.targetUid,
          email: adminFormModal.email,
          displayName: adminFormModal.displayName.trim() || 'ເຈົ້າຂອງໂຮງແຮມ',
          roleLabel:
            adminFormModal.roleLabel.trim() ||
            (adminFormModal.displayAsOwner ? 'ເຈົ້າຂອງໂຮງແຮມ' : 'ຜູ້ບໍລິຫານ (Admin)'),
          displayAsOwner: adminFormModal.displayAsOwner,
          makeAdmin: true,
          adminUid: uid,
          currentStaffList: staffList,
          currentAdminsList: adminsList,
        });
      } else {
        await updateAdminProfile({
          targetUid: adminFormModal.targetUid,
          displayName: adminFormModal.displayName.trim() || 'ເຈົ້າຂອງໂຮງແຮມ',
          roleLabel:
            adminFormModal.roleLabel.trim() ||
            (adminFormModal.displayAsOwner ? 'ເຈົ້າຂອງໂຮງແຮມ' : 'ຜູ້ບໍລິຫານ (Admin)'),
          displayAsOwner: adminFormModal.displayAsOwner,
        });
      }
      setAdminFormModal(null);
    } catch (err) {
      setPermActionError(err instanceof Error ? err.message : 'ບໍ່ສາມາດບັນທຶກຂໍ້ມູນ Admin ໄດ້');
    } finally {
      setAdminFormBusy(false);
    }
  }

  async function handleSubmitSwapAdmin(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner || !swapAdminModal || !swapTargetUid) return;
    const candidate = usersList.find((u) => u.uid === swapTargetUid);
    if (!candidate) return;
    setSwapBusy(true);
    setPermActionError(null);
    try {
      await replaceAdminDelegation({
        oldAdminUid: swapAdminModal.oldAdminUid,
        newTargetUid: candidate.uid,
        newEmail: candidate.email,
        newDisplayName: swapDisplayName.trim() || candidate.displayName || 'ເຈົ້າຂອງໂຮງແຮມ',
        roleLabel:
          swapRoleLabel.trim() ||
          (swapDisplayAsOwner ? 'ເຈົ້າຂອງໂຮງແຮມ' : 'ຜູ້ບໍລິຫານ (Admin)'),
        displayAsOwner: swapDisplayAsOwner,
        removeOldFromUsers: swapRemoveOldUser,
        adminUid: uid,
        currentStaffList: staffList,
        currentAdminsList: adminsList,
      });
      setSwapAdminModal(null);
    } catch (err) {
      setPermActionError(err instanceof Error ? err.message : 'ບໍ່ສາມາດປ່ຽນ Admin ໃໝ່ໄດ້');
    } finally {
      setSwapBusy(false);
    }
  }

  async function handleSubmitEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !editUserModal) return;
    setEditUserBusy(true);
    setPermActionError(null);
    try {
      await updateUserDisplayName({
        targetUid: editUserModal.uid,
        displayName: editUserModal.displayName.trim() || editUserModal.email.split('@')[0],
      });
      setEditUserModal(null);
    } catch (err) {
      setPermActionError(err instanceof Error ? err.message : 'ບໍ່ສາມາດແກ້ໄຂຊື່ຜູ້ໃຊ້ໄດ້');
    } finally {
      setEditUserBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            ຕັ້ງຄ່າໂຮງແຮມ, ບຸກຄະລາກອນ &amp; ກຳນົດສິດ
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            ຈັດການຂໍ້ມູນໂຮງແຮມ, ທະບຽນປະຫວັດພະນັກງານ, ຈ່າຍເງິນເດືອນ ແລະ ສິດການນຳໃຊ້ຕາມຕຳແໜ່ງ
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-2xl p-2">
        {(
          [
            { key: 'hotel', label: 'ຂໍ້ມູນໂຮງແຮມ & ເວລາ', icon: Building2 },
            {
              key: 'hr',
              label: `ທະບຽນພະນັກງານ (${activeEmployees.length})`,
              icon: Users,
            },
            { key: 'payroll', label: 'ກຳນົດ & ຈ່າຍເງິນເດືອນ', icon: Wallet },
            { key: 'permissions', label: 'ກຳນົດສິດ & Gmail', icon: KeyRound },
            { key: 'about', label: 'ກ່ຽວກັບລະບົບ', icon: Info },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.key;
          const isAboutTab = tab.key === 'about';
          return (
            <button
              key={tab.key}
              type="button"
              data-license-allow={isAboutTab ? 'true' : undefined}
              onClick={() => setSubTab(tab.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-teal-100 via-emerald-50 to-sky-100 border-teal-400 text-teal-950 shadow-xs'
                  : isAboutTab && resolvedEvaluatedLicense.isExpired
                  ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                  : 'border-transparent text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {isAboutTab && resolvedEvaluatedLicense.isExpired && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold">
                  ໝົດອາຍຸ
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ========================================== */}
      {/* TAB 5: ABOUT SYSTEM & CREATOR LICENSE RENEWAL */}
      {/* ========================================== */}
      {subTab === 'about' && (
        <SystemAboutPanel
          licenseDoc={licenseDoc}
          evaluated={resolvedEvaluatedLicense}
          licensePermissionBlocked={licensePermissionBlocked}
          isAdmin={isAdmin}
          uid={uid}
          hotelName={hotelName}
          onPreviewWarning={onPreviewLicenseWarning}
        />
      )}

      {/* ========================================== */}
      {/* TAB 1: HOTEL GENERAL SETTINGS & MEAL PRICES */}
      {/* ========================================== */}
      {subTab === 'hotel' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleSaveSettings(e)}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <Building2 className="w-4 h-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">ຂໍ້ມູນໂຮງແຮມ</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ຊື່ໂຮງແຮມ</label>
                <input
                  type="text"
                  required
                  disabled={!isAdmin}
                  maxLength={120}
                  value={hotelName}
                  onChange={(e) => setHotelName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ເບີໂທຕິດຕໍ່</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={40}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ທີ່ຢູ່ໂຮງແຮມ</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={300}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ອີເມວຕິດຕໍ່ (ສະແດງໜ້າແວບສາທາລະນະ)
                </label>
                <input
                  type="email"
                  disabled={!isAdmin}
                  maxLength={200}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="thaprovcoor@gmail.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ສະກຸນເງິນຫຼັກ</label>
                <select
                  disabled={!isAdmin}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                >
                  <option value="LAK">ກີບລາວ (LAK ₭)</option>
                  <option value="THB">ບາດໄທ (THB ฿)</option>
                  <option value="USD">ໂດລາສະຫະລັດ (USD $)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ເວລາ Check-In ມາດຕະຖານ
                </label>
                <input
                  type="time"
                  disabled={!isAdmin}
                  value={checkInTime}
                  onChange={(e) => setCheckInTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ເວລາ Check-Out ມາດຕະຖານ
                </label>
                <input
                  type="time"
                  disabled={!isAdmin}
                  value={checkOutTime}
                  onChange={(e) => setCheckOutTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>
            </div>

            {isAdmin && (
              <div className="flex items-center justify-between pt-2">
                <div>
                  {savedNotice && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <Check className="w-4 h-4" />
                      ບັນທຶກການຕັ້ງຄ່າສຳເລັດແລ້ວ
                    </span>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກການຕັ້ງຄ່າ'}
                </button>
              </div>
            )}
          </form>

          {/* Multi-Building / Multi-Counter Management (3-4+ Buildings in One Compound) */}
          <form
            onSubmit={(e) => void handleSaveBuildings(e)}
            className="bg-white border border-teal-200 rounded-2xl p-6 space-y-5 shadow-2xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    ຈັດການໂຮງແຮມຫຼາຍຫຼັງ &amp; ເຄົາເຕີ (3–4 ຫຼັງ ໃນເດີນດຽວກັນ)
                  </h3>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                    ແຕ່ລະເຄົາເຕີຈະລັອກໃຫ້ພະນັກງານເຫັນສະເພາະຫຼັງທີ່ຮັບຜິດຊອບ (ຕັ້ງຄ່າທີ່ແຖບ &quot;ສິດການນຳໃຊ້&quot;), ສ່ວນເຈົ້າຂອງສາມາດເບິ່ງລວມທຸກຫຼັງ ຫຼື ສະຫຼັບເບິ່ງແຕ່ລະຫຼັງຈາກແຖບດ້ານເທິງໄດ້ທັນທີ.
                  </p>
                </div>
              </div>
              {isAdmin && buildingsDraft.length < 10 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextNum = buildingsDraft.length + 1;
                    setBuildingsDraft((prev) => [
                      ...prev,
                      {
                        id: `bldg_${nextNum}`,
                        name: `ຫຼັງທີ ${nextNum}`,
                        code: `B${nextNum}`,
                        counterLabel: `ເຄົາເຕີ ${nextNum}`,
                        active: true,
                      },
                    ]);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 bg-teal-50 text-teal-900 text-xs font-semibold hover:bg-teal-100 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>ເພີ່ມຫຼັງໃໝ່</span>
                </button>
              )}
            </div>

            <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-[11px] text-sky-950 space-y-1">
              <div className="font-bold">
                ວິທີແຍກແຕ່ລະເຄົາເຕີບໍ່ໃຫ້ເຫັນກັນ (B1, B2, B3, B4 ແຍກຂາດຈາກກັນ — ເຈົ້າຂອງເຫັນໝົດຄົນດຽວ):
              </div>
              <div className="text-sky-900 leading-relaxed">
                1) ຕັ້ງຊື່ແຕ່ລະຫຼັງ ແລະ ຈັດສັນຊັ້ນ/ຫ້ອງເຂົ້າແຕ່ລະຫຼັງດ້ານລຸ່ມ · 2) ຄອມແຕ່ລະເຄົາເຕີໃຫ້ລັອກອິນດ້ວຍ Gmail ພະນັກງານແຍກກັນ (ເຊັ່ນ: ເຄົາເຕີ 1 ໃຊ້ Gmail 1, ເຄົາເຕີ 2 ໃຊ້ Gmail 2...) · 3) ເຂົ້າແຖບ <strong>&quot;ສິດການນຳໃຊ້&quot;</strong> ແລ້ວເລືອກ <strong>&quot;ລັອກສະເພາະ: ຫຼັງທີ X&quot;</strong> ໃຫ້ແຕ່ລະ Gmail (B1 ຈະເຫັນແຕ່ B1, B2 ເຫັນແຕ່ B2, ບໍ່ສາມາດເຫັນກັນໄດ້ ມີແຕ່ Gmail ເຈົ້າຂອງທີ່ເຫັນລວມທຸກຫຼັງ).
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {buildingsDraft.map((b, idx) => {
                const floorCountForBldg = allFloors.filter(
                  (f) => resolveRecordBuildingId(f.buildingId) === b.id
                ).length;
                const roomCountForBldg = allRooms.filter((r) => {
                  const fl = allFloors.find((f) => f.id === r.floorId);
                  return resolveRecordBuildingId(r.buildingId ?? fl?.buildingId) === b.id;
                }).length;
                return (
                  <div
                    key={b.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 ${
                      b.active !== false
                        ? 'border-slate-200 bg-slate-50/60'
                        : 'border-slate-200 bg-slate-100/70 opacity-70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-900">
                        <span className="px-1.5 py-0.5 rounded bg-teal-700 text-white font-mono text-[10px]">
                          {b.code || `B${idx + 1}`}
                        </span>
                        <span>{b.name || `ຫຼັງທີ ${idx + 1}`}</span>
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="font-mono text-slate-500">
                          {floorCountForBldg} ຊັ້ນ · {roomCountForBldg} ຫ້ອງ
                        </span>
                        {b.id !== DEFAULT_BUILDING_ID && isAdmin && (
                          <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={b.active !== false}
                              onChange={(e) =>
                                setBuildingsDraft((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, active: e.target.checked } : item
                                  )
                                )
                              }
                            />
                            <span>ເປີດໃຊ້</span>
                          </label>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                          ຊື່ອາຄານ / ຫຼັງ
                        </label>
                        <input
                          type="text"
                          disabled={!isAdmin}
                          maxLength={80}
                          value={b.name}
                          onChange={(e) =>
                            setBuildingsDraft((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, name: e.target.value } : item
                              )
                            )
                          }
                          placeholder={`ຫຼັງທີ ${idx + 1}`}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                          ລະຫັດຫຍໍ້
                        </label>
                        <input
                          type="text"
                          disabled={!isAdmin}
                          maxLength={12}
                          value={b.code}
                          onChange={(e) =>
                            setBuildingsDraft((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, code: e.target.value } : item
                              )
                            )
                          }
                          placeholder={`B${idx + 1}`}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                        ຊື່ເຄົາເຕີ / ຈຸດປະຈຳການ
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        maxLength={60}
                        value={b.counterLabel ?? ''}
                        onChange={(e) =>
                          setBuildingsDraft((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, counterLabel: e.target.value } : item
                            )
                          )
                        }
                        placeholder={`ເຄົາເຕີ ${idx + 1}`}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {isAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div>
                  {buildingsSavedNotice && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <Check className="w-4 h-4" />
                      ບັນທຶກລາຍຊື່ອາຄານ &amp; ເຄົາເຕີສຳເລັດແລ້ວ
                    </span>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={buildingsSaving}
                  className="px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                >
                  {buildingsSaving ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກລາຍຊື່ຫຼັງ & ເຄົາເຕີ'}
                </button>
              </div>
            )}

            {/* Floor -> Building Assignment Mapping */}
            {allFloors.length > 0 && (
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      ຈັດສັນຊັ້ນ &amp; ຫ້ອງພັກ ເຂົ້າແຕ່ລະຫຼັງ
                    </div>
                    <p className="text-[11px] text-slate-500">
                      ເລືອກວ່າແຕ່ລະຊັ້ນຢູ່ຫຼັງໃດ (ຫ້ອງທັງໝົດໃນຊັ້ນນັ້ນຈະຍ້າຍຕາມອັດຕະໂນມັດ)
                    </p>
                  </div>
                  {floorBuildingNotice && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                      <Check className="w-3.5 h-3.5" />
                      {floorBuildingNotice}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {[...allFloors]
                    .sort((a, b) => a.floorNumber - b.floorNumber)
                    .map((fl) => {
                      const assignedId = resolveRecordBuildingId(fl.buildingId);
                      const floorRoomsCount = allRooms.filter((r) => r.floorId === fl.id).length;
                      const isFloorBusy = floorBuildingBusyId === fl.id;
                      return (
                        <div
                          key={fl.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {fl.name}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500">
                              {floorRoomsCount} ຫ້ອງ
                            </div>
                          </div>
                          <select
                            disabled={!isAdmin || isFloorBusy}
                            value={assignedId}
                            onChange={(e) => void handleReassignFloorBuilding(fl, e.target.value)}
                            className="px-2 py-1 text-[11px] font-semibold border border-teal-300 rounded-lg bg-white text-teal-950 disabled:opacity-60 cursor-pointer"
                          >
                            {configuredBuildings.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.code} · {b.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </form>

          {/* Editable Website Copy, Headings & Images */}
          <form
            onSubmit={(e) => void handleSaveWebsiteContent(e)}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-teal-700" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    ຂໍ້ຄວາມ, ຫົວຂໍ້ &amp; ຮູບພາບໜ້າແວບ (Public Website)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    ແກ້ໄຂຄຳຂວັນໜ້າປົກ, ເນື້ອໃນແນະນຳໂຮງແຮມ, ຈຸດເດັ່ນ 4 ຂໍ້ ແລະ ຮູບພາບທີ່ສະແດງໃຫ້ແຂກເຫັນໃນໜ້າແວບຫຼັກ
                  </p>
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setHeroTitle(DEFAULT_PUBLIC_HOTEL_INFO.heroTitle ?? '');
                    setHeroSubtitle(DEFAULT_PUBLIC_HOTEL_INFO.heroSubtitle ?? '');
                    setHeroImageUrl('');
                    setAboutTitle(DEFAULT_PUBLIC_HOTEL_INFO.aboutTitle ?? '');
                    setAboutDescription(DEFAULT_PUBLIC_HOTEL_INFO.aboutDescription ?? '');
                    setAboutImageUrl('');
                    setAboutHighlights([...(DEFAULT_PUBLIC_HOTEL_INFO.aboutHighlights ?? [])]);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>ຄືນຄ່າເລີ່ມຕົ້ນ</span>
                </button>
              )}
            </div>

            {webImgError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {webImgError}
              </div>
            )}

            {/* Section 1: Hero Banner */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
              <div className="text-xs font-semibold text-teal-950">
                1) ສ່ວນໜ້າປົກດ້ານເທິງ (Hero Banner)
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-5 space-y-2">
                  <div className="relative aspect-[16/9] rounded-xl overflow-hidden border border-slate-200 bg-slate-200">
                    <img
                      src={
                        (heroImageUrl ? convertGoogleDriveImageUrl(heroImageUrl) : '') || lobbyHeroImg
                      }
                      alt="ຮູບໜ້າປົກ"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        if (e.currentTarget.src !== lobbyHeroImg) {
                          e.currentTarget.src = lobbyHeroImg;
                        }
                      }}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-slate-950/75 text-white text-[10px]">
                      {heroImageUrl ? 'ຮູບທີ່ກຳນົດເອງ' : 'ຮູບມາດຕະຖານ'}
                    </span>
                  </div>

                  {isAdmin && (
                    <div className="space-y-1.5">
                      <input
                        ref={heroPhotoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setWebImgError(null);
                          try {
                            const dataUrl = await resizeImageToDataUrl(file, 900, 0.72, 185000);
                            setHeroImageUrl(dataUrl);
                          } catch (err) {
                            setWebImgError(
                              err instanceof Error ? err.message : 'ອັບໂຫຼດຮູບໜ້າປົກບໍ່ສຳເລັດ'
                            );
                          }
                        }}
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => heroPhotoInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-teal-300 text-teal-900 text-[11px] font-semibold rounded-lg hover:bg-teal-50 cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>ອັບໂຫຼດຮູບໜ້າປົກ</span>
                        </button>
                        {heroImageUrl && (
                          <button
                            type="button"
                            onClick={() => setHeroImageUrl('')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 text-slate-600 text-[11px] rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>ໃຊ້ຮູບເດີມ</span>
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        maxLength={200000}
                        value={heroImageUrl.startsWith('data:') ? '' : heroImageUrl}
                        onChange={(e) => setHeroImageUrl(e.target.value)}
                        placeholder={
                          heroImageUrl.startsWith('data:')
                            ? 'ກຳລັງໃຊ້ຮູບທີ່ອັບໂຫຼດ (ຫຼື ວາງລິ້ງ URL ໃໝ່)'
                            : 'ຫຼື ວາງລິ້ງຮູບ (URL / Google Drive)...'
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ຫົວຂໍ້ຫຼັກໜ້າປົກ (ຕໍ່ທ້າຍຊື່ໂຮງແຮມ)
                    </label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      maxLength={150}
                      value={heroTitle}
                      onChange={(e) => setHeroTitle(e.target.value)}
                      placeholder="ພັກຜ່ອນຢ່າງສະຫງົບ ແລະ ອົບອຸ່ນໃຈກາງເມືອງ"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ຄຳອະທິບາຍໃຕ້ຫົວຂໍ້ຫຼັກ
                    </label>
                    <textarea
                      rows={3}
                      disabled={!isAdmin}
                      maxLength={400}
                      value={heroSubtitle}
                      onChange={(e) => setHeroSubtitle(e.target.value)}
                      placeholder="ຫ້ອງພັກສະອາດ ສະດວກສະບາຍ..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: About & Highlights */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
              <div className="text-xs font-semibold text-teal-950">
                2) ສ່ວນ &quot;ກ່ຽວກັບພວກເຮົາ&quot; &amp; ຈຸດເດັ່ນບໍລິການ
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-5 space-y-2">
                  <div className="relative aspect-[16/10] rounded-xl overflow-hidden border border-slate-200 bg-slate-200">
                    <img
                      src={
                        (aboutImageUrl ? convertGoogleDriveImageUrl(aboutImageUrl) : '') ||
                        suitePreviewImg
                      }
                      alt="ຮູບບັນຍາກາດພາຍໃນ"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        if (e.currentTarget.src !== suitePreviewImg) {
                          e.currentTarget.src = suitePreviewImg;
                        }
                      }}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-slate-950/75 text-white text-[10px]">
                      {aboutImageUrl ? 'ຮູບທີ່ກຳນົດເອງ' : 'ຮູບມາດຕະຖານ'}
                    </span>
                  </div>

                  {isAdmin && (
                    <div className="space-y-1.5">
                      <input
                        ref={aboutPhotoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setWebImgError(null);
                          try {
                            const dataUrl = await resizeImageToDataUrl(file, 900, 0.72, 185000);
                            setAboutImageUrl(dataUrl);
                          } catch (err) {
                            setWebImgError(
                              err instanceof Error ? err.message : 'ອັບໂຫຼດຮູບບັນຍາກາດພາຍໃນບໍ່ສຳເລັດ'
                            );
                          }
                        }}
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => aboutPhotoInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-teal-300 text-teal-900 text-[11px] font-semibold rounded-lg hover:bg-teal-50 cursor-pointer"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>ອັບໂຫຼດຮູບບັນຍາກາດ</span>
                        </button>
                        {aboutImageUrl && (
                          <button
                            type="button"
                            onClick={() => setAboutImageUrl('')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 text-slate-600 text-[11px] rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>ໃຊ້ຮູບເດີມ</span>
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        maxLength={200000}
                        value={aboutImageUrl.startsWith('data:') ? '' : aboutImageUrl}
                        onChange={(e) => setAboutImageUrl(e.target.value)}
                        placeholder={
                          aboutImageUrl.startsWith('data:')
                            ? 'ກຳລັງໃຊ້ຮູບທີ່ອັບໂຫຼດ (ຫຼື ວາງລິ້ງ URL ໃໝ່)'
                            : 'ຫຼື ວາງລິ້ງຮູບ (URL / Google Drive)...'
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ຫົວຂໍ້ &quot;ກ່ຽວກັບພວກເຮົາ&quot;
                    </label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      maxLength={150}
                      value={aboutTitle}
                      onChange={(e) => setAboutTitle(e.target.value)}
                      placeholder="ບໍລິການດ້ວຍຄວາມເປັນມິດ ແບບຄົນລາວ"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ເນື້ອໃນແນະນຳໂຮງແຮມ
                    </label>
                    <textarea
                      rows={3}
                      disabled={!isAdmin}
                      maxLength={600}
                      value={aboutDescription}
                      onChange={(e) => setAboutDescription(e.target.value)}
                      placeholder="ພວກເຮົາເປີດບໍລິການມາຫຼາຍປີ..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    />
                  </div>

                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-slate-700">
                        ຈຸດເດັ່ນທີສະແດງໃນບັອກ (ສູງສຸດ 8 ຂໍ້)
                      </label>
                      {isAdmin && aboutHighlights.length < 8 && (
                        <button
                          type="button"
                          onClick={() => setAboutHighlights((prev) => [...prev, ''])}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>ເພີ່ມຂໍ້</span>
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {aboutHighlights.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            disabled={!isAdmin}
                            maxLength={100}
                            value={item}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setAboutHighlights((prev) =>
                                prev.map((v, i) => (i === idx ? nextVal : v))
                              );
                            }}
                            placeholder={`ຈຸດເດັ່ນຂໍ້ ${idx + 1}`}
                            className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                          />
                          {isAdmin && aboutHighlights.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setAboutHighlights((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1.5 text-slate-400 hover:text-rose-600 border border-slate-200 bg-white rounded-lg cursor-pointer"
                              title="ລຶບຂໍ້ນີ້"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {isAdmin && (
              <div className="flex items-center justify-between pt-1">
                <div>
                  {webSavedNotice && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <Check className="w-4 h-4" />
                      ບັນທຶກຂໍ້ຄວາມ &amp; ຮູບພາບໜ້າແວບສຳເລັດແລ້ວ
                    </span>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={webSaving}
                  className="px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                >
                  {webSaving ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກຂໍ້ຄວາມ & ຮູບໜ້າແວບ'}
                </button>
              </div>
            )}
          </form>

          {isAdmin && floorsCount === 0 && (
            <div className="bg-gradient-to-r from-slate-50 via-white to-teal-50/60 border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  ສ້າງໂຄງສ້າງໂຮງແຮມ 5 ຊັ້ນເລີ່ມຕົ້ນ (30 ຫ້ອງ)
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  ສ້າງຊັ້ນ 1 ຫາ ຊັ້ນ 5 ພ້ອມຫ້ອງ Standard, Deluxe, Suite ແລະ VIP ອັດຕະໂນມັດ
                </p>
              </div>
              <button
                type="button"
                disabled={seeding}
                onClick={async () => {
                  setSeeding(true);
                  try {
                    await initializeDefaultFiveFloorHotel(uid, staffUids);
                  } finally {
                    setSeeding(false);
                  }
                }}
                className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                {seeding ? 'ກຳລັງສ້າງ...' : 'ສ້າງໂຮງແຮມ 5 ຊັ້ນ'}
              </button>
            </div>
          )}

          {isAdmin && (
            <div className="bg-gradient-to-br from-emerald-50/80 via-white to-teal-50/70 border border-teal-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <img
                    src="/pwa-192x192.png?v=2"
                    alt={hotelName}
                    className="w-12 h-12 rounded-xl object-cover shadow-xs border border-emerald-700/20 shrink-0"
                  />
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-teal-800 uppercase tracking-wide">
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>ແອບສຳລັບເຈົ້າຂອງ &amp; ຜູ້ບໍລິຫານ</span>
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-0.5">
                      ແຊຣ໌ລິ້ງ &amp; QR ຕິດຕັ້ງໄອຄອນແອບລົງໜ້າຈໍມືຖື / ແທັບເລັດ
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      ສົ່ງລິ້ງນີ້ໃຫ້ເຈົ້າຂອງ ຫຼື ຜູ້ບໍລິຫານ ເມື່ອເປີດໃນມືຖື/ແທັບເລັດຈະສາມາດເພີ່ມໄອຄອນແອບທີ່ມີໂລໂກ້ໂຮງແຮມລົງໜ້າຈໍຫຼັກ ເພື່ອກົດເຂົ້າຕິດຕາມ ແລະ ບໍລິຫານໄດ້ທັນທີ.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowOwnerQrModal(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 text-white text-xs font-semibold hover:from-teal-800 hover:to-emerald-800 shadow-xs cursor-pointer"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>ເປີດ QR ແອບເຈົ້າຂອງ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyOwnerPortalLink()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-teal-300 text-teal-900 text-xs font-semibold hover:bg-teal-50 cursor-pointer"
                  >
                    {ownerLinkCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700">ຄັດລອກລິ້ງແລ້ວ</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5" />
                        <span>ຄັດລອກລິ້ງແຊຣ໌</span>
                      </>
                    )}
                  </button>
                  <a
                    href="/?app=owner"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-medium hover:bg-slate-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>ເປີດໜ້າຕິດຕັ້ງ</span>
                  </a>
                </div>
              </div>

              <div className="bg-white/90 border border-teal-200/80 rounded-xl px-3.5 py-2 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-teal-900 break-all">{ownerPortalUrl}</span>
                <span className="text-[11px] text-slate-500">
                  ຮອງຮັບ iPhone / iPad (Safari Add to Home Screen) &amp; Android Chrome
                </span>
              </div>
            </div>
          )}

          {isAdmin && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-teal-700 mt-0.5 shrink-0" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        ເຊື່ອມຕໍ່ Firebase &amp; Deploy firestore.rules (Model App Hotel)
                      </h3>
                      {fbLockEnabled && fbSavedPin ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-[10px] font-semibold text-amber-900">
                          <Lock className="w-3 h-3" />
                          ປ້ອງກັນດ້ວຍລະຫັດຜ່ານ
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-medium text-slate-600">
                          <Unlock className="w-3 h-3" />
                          ບໍ່ໄດ້ລັອກລະຫັດ
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Project:{' '}
                      <span className="font-semibold text-slate-700">
                        Model Apps All Hotel
                      </span>{' '}
                      (<span className="font-mono">{firebaseProjectId}</span>) · Owner Admin:{' '}
                      <span className="font-mono text-teal-800">{BOOTSTRAPPED_ADMIN_EMAIL}</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleFbPanel}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer shrink-0 ${
                    fbPanelOpen
                      ? 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800'
                      : 'bg-teal-50 border-teal-300 text-teal-900 hover:bg-teal-100'
                  }`}
                >
                  {fbPanelOpen ? (
                    <>
                      <ChevronUp className="w-4 h-4" />
                      <span>ປິດເກັບເມນູ</span>
                    </>
                  ) : (
                    <>
                      {fbLockEnabled && fbSavedPin ? (
                        <Lock className="w-3.5 h-3.5 text-amber-700" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                      <span>ເປີດເມນູ Firebase &amp; Deploy Rules</span>
                    </>
                  )}
                </button>
              </div>

              {!fbPanelOpen && showFbUnlockPrompt && (
                <form
                  onSubmit={handleUnlockFbPanel}
                  className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                    <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>ກະລຸນາປ້ອນລະຫັດຜ່ານເພື່ອເປີດເມນູ ເຊື່ອມຕໍ່ Firebase &amp; Deploy Rules</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      autoFocus
                      value={fbPinAttempt}
                      onChange={(e) => {
                        setFbPinAttempt(e.target.value);
                        setFbPinError(null);
                      }}
                      placeholder="ປ້ອນລະຫັດຜ່ານ..."
                      className="flex-1 min-w-[180px] px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg font-mono"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 bg-amber-900 text-white text-xs font-semibold rounded-lg hover:bg-amber-950 cursor-pointer"
                    >
                      ຢືນຢັນເປີດເມນູ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowFbUnlockPrompt(false);
                        setFbPinAttempt('');
                        setFbPinError(null);
                      }}
                      className="px-3 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      ຍົກເລີກ
                    </button>
                  </div>
                  {fbPinError && (
                    <div className="text-xs font-medium text-rose-700">{fbPinError}</div>
                  )}
                </form>
              )}

              {fbPanelOpen && (
                <div className="pt-4 border-t border-slate-100 space-y-4">
                  {/* Optional Password Lock Configuration Bar */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                        <KeyRound className="w-4 h-4 text-teal-700" />
                        <span>ຕັ້ງຄ່າລະຫັດຜ່ານປ້ອງກັນເມນູ Firebase (ເລືອກເປີດ/ປິດໄດ້)</span>
                      </div>
                      <a
                        href={`https://console.firebase.google.com/project/${firebaseProjectId}/firestore/rules`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>ເປີດ Firebase Console (Rules)</span>
                      </a>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="password"
                        value={fbNewPinInput}
                        onChange={(e) => {
                          setFbNewPinInput(e.target.value);
                          setFbLockNotice(null);
                        }}
                        placeholder={
                          fbLockEnabled && fbSavedPin
                            ? 'ປ້ອນລະຫັດໃໝ່ (ຢ່າງໜ້ອຍ 4 ຕົວ) ເພື່ອປ່ຽນ'
                            : 'ຕັ້ງລະຫັດຜ່ານໃໝ່ (ຢ່າງໜ້ອຍ 4 ຕົວ)'
                        }
                        className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveFbLockSetting(true, fbNewPinInput || fbSavedPin)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>{fbLockEnabled ? 'ບັນທຶກ/ປ່ຽນລະຫັດ' : 'ເປີດໃຊ້ລະຫັດປ້ອງກັນ'}</span>
                      </button>
                      {fbLockEnabled && (
                        <button
                          type="button"
                          onClick={() => handleSaveFbLockSetting(false, '')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-rose-300 text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>ປິດການລັອກລະຫັດ</span>
                        </button>
                      )}
                    </div>
                    {fbLockNotice && (
                      <div className="text-[11px] font-medium text-teal-800">{fbLockNotice}</div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={autoDeployingRules}
                      onClick={() => void handleAutoDeployRulesInBrowser()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${autoDeployingRules ? 'animate-spin' : ''}`} />
                      <span>
                        {autoDeployingRules
                          ? 'ກຳລັງ Deploy firestore.rules ອັດຕະໂນມັດ...'
                          : 'Deploy firestore.rules ອັດຕະໂນມັດ (1 ຄລິກ · ບໍ່ຕ້ອງຍ້າຍຟາຍ)'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadRulesBat}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Deploy firestore.rules (ດາວໂຫຼດ .bat Windows)</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadRulesCommand}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>ດາວໂຫຼດ .command (Mac)</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadComputerInstaller}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>ດາວໂຫຼດຕົວຕິດຕັ້ງຄອມ (Install-Model-App-Hotel.bat)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyRulesContent(firestoreRulesRaw, 'rules')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      {rulesCopyStatus === 'rules' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-700">ຄັດລອກ firestore.rules ແລ້ວ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>ຄັດລອກ firestore.rules</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyRulesContent(rulesDeployCliCommand, 'cli')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      {rulesCopyStatus === 'cli' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-700">ຄັດລອກຄຳສັ່ງ CLI ແລ້ວ</span>
                        </>
                      ) : (
                        <>
                          <Terminal className="w-3.5 h-3.5" />
                          <span>ຄັດລອກຄຳສັ່ງ CLI</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowRulesPreview((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      <span>{showRulesPreview ? 'ເຊື່ອງໂຄ້ດ Rules' : 'ເບິ່ງໂຄ້ດ firestore.rules'}</span>
                    </button>
                  </div>

                  {autoDeployResult && (
                    <div
                      className={`rounded-xl px-4 py-3 text-xs border ${
                        autoDeployResult.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-medium'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {autoDeployResult.message}
                    </div>
                  )}

                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      ຄຳສັ່ງ CLI: <code className="font-mono text-slate-900">{rulesDeployCliCommand}</code>
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Project No: <span className="font-mono">124437418770</span> · ເຂົ້າສູ່ລະບົບ Firebase ດ້ວຍ{' '}
                      <span className="font-mono">{BOOTSTRAPPED_ADMIN_EMAIL}</span>
                    </span>
                  </div>

                  {showRulesPreview && (
                    <pre className="max-h-72 overflow-auto bg-slate-900 text-slate-100 text-[11px] font-mono p-4 rounded-xl border border-slate-800 whitespace-pre">
                      {firestoreRulesRaw}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 2: HR EMPLOYEE REGISTRY & ARCHIVE      */}
      {/* ========================================== */}
      {subTab === 'hr' && (
        <div className="space-y-5">
          {/* Soft Gradient Summary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 via-white to-emerald-50/80 p-4">
              <div className="text-xs text-slate-600">ພະນັກງານທີ່ເຮັດວຽກຢູ່</div>
              <div className="text-2xl font-bold font-mono text-teal-950 mt-1 tabular-nums">
                {hrStats.activeCount} ຄົນ
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                ໃໝ່ {hrStats.newStaff} · ເກົ່າ {hrStats.existingStaff}
              </div>
            </div>

            <div className="rounded-2xl border border-pink-200 bg-gradient-to-br from-pink-50 via-white to-fuchsia-50/70 p-4">
              <div className="text-xs text-slate-600">ພະນັກງານຍິງ</div>
              <div className="text-2xl font-bold font-mono text-pink-900 mt-1 tabular-nums">
                {hrStats.female} ຄົນ
              </div>
              <div className="text-[11px] text-slate-500 mt-1">ກຳລັງປະຈຳການ</div>
            </div>

            <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-cyan-50/80 p-4">
              <div className="text-xs text-slate-600">ພະນັກງານຊາຍ</div>
              <div className="text-2xl font-bold font-mono text-sky-900 mt-1 tabular-nums">
                {hrStats.male} ຄົນ
              </div>
              <div className="text-[11px] text-slate-500 mt-1">ກຳລັງປະຈຳການ</div>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50/70 p-4">
              <div className="text-xs text-slate-600">ແຟ້ມປະຫວັດ (ອອກແລ້ວ)</div>
              <div className="text-2xl font-bold font-mono text-amber-900 mt-1 tabular-nums">
                {hrStats.resignedCount} ຄົນ
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                ເງິນເດືອນລວມ/ເດືອນ {formatMoney(hrStats.totalMonthlyPayroll, activeCurrency)}
              </div>
            </div>
          </div>

          {/* Position Headcount Breakdown Grid */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  ສະຫຼຸບຈຳນວນພະນັກງານແຍກຕາມຕຳແໜ່ງ ({EMPLOYEE_POSITIONS.length} ຕຳແໜ່ງ)
                </h3>
                <p className="text-[11px] text-slate-500">
                  ກົດປຸ່ມ + ເພື່ອເພີ່ມພະນັກງານໃນຕຳແໜ່ງນັ້ນ ຫຼື ກົດໃສ່ກາດເພື່ອກອງລາຍຊື່
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => openAddEmployeeModal('counter')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-700 text-white text-xs font-semibold rounded-xl hover:bg-teal-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>ເພີ່ມພະນັກງານໃໝ່</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {positionHeadcounts.map((pos) => {
                const selected = hrPosFilter === pos.code;
                return (
                  <div
                    key={pos.code}
                    className={`rounded-xl border p-3 transition-all ${
                      selected
                        ? 'bg-gradient-to-br from-teal-100/90 via-emerald-50 to-sky-50 border-teal-500 ring-1 ring-teal-300'
                        : 'bg-gradient-to-br from-slate-50/70 via-white to-teal-50/30 border-slate-200 hover:border-teal-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => setHrPosFilter((prev) => (prev === pos.code ? 'all' : pos.code))}
                        className="text-left flex-1 cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-900 line-clamp-1">
                          {pos.label}
                        </div>
                        <div className="text-lg font-bold font-mono text-teal-900 tabular-nums mt-0.5">
                          {pos.count} <span className="text-[11px] font-normal text-slate-500">ຄົນ</span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          ຍິງ {pos.female} · ຊາຍ {pos.male}
                        </div>
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => openAddEmployeeModal(pos.code)}
                          title={`ເພີ່ມ ${pos.label}`}
                          className="p-1 rounded-lg bg-white border border-slate-200 text-teal-700 hover:bg-teal-50 cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active vs Archive Switcher & Search */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHrViewMode('active')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border cursor-pointer ${
                    hrViewMode === 'active'
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>ພະນັກງານປະຈຸບັນ ({activeEmployees.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHrViewMode('resigned')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border cursor-pointer ${
                    hrViewMode === 'resigned'
                      ? 'bg-amber-700 text-white border-amber-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>ແຟ້ມປະຫວັດ / ອອກແລ້ວ ({resignedEmployees.length})</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={hrSearch}
                    onChange={(e) => setHrSearch(e.target.value)}
                    placeholder="ຄົ້ນຫາຊື່, ເບີໂທ, ຕຳແໜ່ງ..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg w-52"
                  />
                </div>
                {hrPosFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setHrPosFilter('all')}
                    className="text-xs text-teal-700 hover:underline px-2 cursor-pointer"
                  >
                    ລ້າງຕົວກອງຕຳແໜ່ງ
                  </button>
                )}
              </div>
            </div>

            {filteredHrEmployees.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                {hrViewMode === 'active'
                  ? 'ຍັງບໍ່ມີລາຍຊື່ພະນັກງານໃນໝວດນີ້ — ກົດປຸ່ມ "+ ເພີ່ມພະນັກງານໃໝ່" ເພື່ອບັນທຶກປະຫວັດ'
                  : 'ຍັງບໍ່ມີລາຍຊື່ພະນັກງານທີ່ອອກແລ້ວໃນແຟ້ມປະຫວັດ'}
              </div>
            ) : (
              <DragScrollContainer>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="text-left px-4 py-3 font-medium">ຊື່-ນາມສະກຸນ</th>
                      <th className="text-left px-4 py-3 font-medium">ເພດ / ປະເພດ</th>
                      <th className="text-left px-4 py-3 font-medium">ຕຳແໜ່ງ</th>
                      <th className="text-left px-4 py-3 font-medium">ເບີໂທ</th>
                      <th className="text-left px-4 py-3 font-medium">
                        {hrViewMode === 'active' ? 'ວັນທີເຂົ້າວຽກ' : 'ເຂົ້າ - ອອກ / ເຫດຜົນ'}
                      </th>
                      <th className="text-right px-4 py-3 font-medium">ເງິນເດືອນ</th>
                      {isAdmin && <th className="text-right px-4 py-3 font-medium">ຈັດການ</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredHrEmployees.map((emp) => (
                      <tr key={emp.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <PersonAvatar
                              name={emp.fullName}
                              photoUrl={emp.photoUrl}
                              sizeClass="w-9 h-9"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900">{emp.fullName}</div>
                              {emp.email ? (
                                <div className="text-[11px] font-mono text-slate-500">{emp.email}</div>
                              ) : (
                                <div className="text-[10px] text-slate-400">ບໍ່ມີອີເມວ (ບໍ່ໃຊ້ລະບົບ)</div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              emp.gender === 'female' ? 'text-pink-700' : 'text-sky-700'
                            }`}
                          >
                            {emp.gender === 'female' ? 'ຍິງ' : 'ຊາຍ'}
                          </span>
                          <span className="text-slate-400 mx-1">·</span>
                          <span className="text-slate-600">
                            {emp.employmentType === 'new' ? 'ພະນັກງານໃໝ່' : 'ພະນັກງານເກົ່າ'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                          {emp.positionLabel}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                          {emp.phone || '-'}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          <div className="font-mono">{emp.startDate}</div>
                          {emp.status === 'resigned' && (
                            <div className="text-[11px] text-amber-800 mt-0.5">
                              ອອກ: {emp.resignedDate} {emp.resignReason ? `(${emp.resignReason})` : ''}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatMoney(emp.monthlySalary, activeCurrency)}
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditEmployeeModal(emp)}
                                className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer"
                                title="ແກ້ໄຂຂໍ້ມູນ"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {emp.status === 'active' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResignTarget(emp);
                                    setResignDate(today);
                                    setResignReason('');
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-semibold border border-amber-300 bg-amber-50 text-amber-900 rounded-lg hover:bg-amber-100 cursor-pointer"
                                >
                                  ອອກແລ້ວ
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void rehireEmployee(emp.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-emerald-300 bg-emerald-50 text-emerald-900 rounded-lg hover:bg-emerald-100 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>ກັບເຂົ້າເຮັດວຽກ</span>
                                  </button>
                                  {confirmDeleteEmpId === emp.id ? (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await deleteEmployee(emp.id);
                                        setConfirmDeleteEmpId(null);
                                      }}
                                      className="px-2.5 py-1 text-[11px] font-semibold bg-rose-600 text-white rounded-lg cursor-pointer"
                                    >
                                      ຢືນຢັນລຶບ
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteEmpId(emp.id)}
                                      className="p-1.5 border border-slate-200 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                      title="ລຶບປະຫວັດຖາວອນ"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DragScrollContainer>
            )}
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 3: POSITION SALARIES & 1-CLICK PAYROLL */}
      {/* ========================================== */}
      {subTab === 'payroll' && (
        <div className="space-y-6">
          {/* Position Default Salary Config */}
          <form
            onSubmit={(e) => void handleSavePositionSalaries(e)}
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  ກຳນົດຖານເງິນເດືອນມາດຕະຖານໃຫ້ແຕ່ລະຕຳແໜ່ງ
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  ເມື່ອເພີ່ມພະນັກງານໃໝ່ ລະບົບຈະດຶງອັດຕາເງິນເດືອນຂອງຕຳແໜ່ງນັ້ນມາໃສ່ໃຫ້ອັດຕະໂນມັດ
                </p>
              </div>
              {isAdmin && (
                <div className="flex items-center gap-3">
                  {salarySavedNotice && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <Check className="w-4 h-4" />
                      ບັນທຶກແລ້ວ
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={salarySaving}
                    className="px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-xl hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                  >
                    {salarySaving ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກຖານເງິນເດືອນ'}
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {EMPLOYEE_POSITIONS.map((pos) => (
                <div
                  key={pos.code}
                  className="rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50/70 via-white to-teal-50/30 p-3 space-y-1.5"
                >
                  <label className="block text-xs font-semibold text-slate-800">{pos.label}</label>
                  <FormattedNumberInput
                    min={0}
                    disabled={!isAdmin}
                    allowDecimal={activeCurrency === 'USD'}
                    value={positionSalaries[pos.code] ?? pos.defaultSalary}
                    onChange={(val) =>
                      setPositionSalaries((prev) => ({
                        ...prev,
                        [pos.code]: val,
                      }))
                    }
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white font-mono disabled:bg-slate-50"
                  />
                </div>
              ))}
            </div>
          </form>

          {/* One-Click Monthly Payroll Checklist */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 bg-gradient-to-r from-emerald-50/60 via-white to-sky-50/60 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  ຈ່າຍເງິນເດືອນພະນັກງານປະຈຳເດືອນ ({payrollMonth})
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  ກົດໃສ່ຊື່ພະນັກງານເພື່ອກົດຈ່າຍ, ບັນທຶກວັນທີ່ຈ່າຍ, ຊື່ຜູ້ຢັ້ງຢືນ ແລະ ລົງບັນຊີລາຍຈ່າຍອັດຕະໂນມັດ
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="text-right text-xs">
                  <div className="text-slate-500">ຈ່າຍແລ້ວເດືອນນີ້</div>
                  <div className="font-mono font-bold text-emerald-800 tabular-nums">
                    {formatMoney(payrollMonthTotalPaid, activeCurrency)}
                  </div>
                </div>
                <input
                  type="month"
                  value={payrollMonth}
                  onChange={(e) => setPayrollMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
            </div>

            {activeEmployees.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                ຍັງບໍ່ມີພະນັກງານປະຈຸບັນໃນທະບຽນ — ກະລຸນາເພີ່ມພະນັກງານໃນແຖບ &quot;ທະບຽນພະນັກງານ&quot; ກ່ອນ
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {activeEmployees.map((emp) => {
                  const paidRec = paidByEmpForMonth.get(emp.id);
                  return (
                    <div
                      key={emp.id}
                      className={`p-4 flex flex-wrap items-center justify-between gap-3 ${
                        paidRec ? 'bg-emerald-50/35' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-3">
                        <PersonAvatar
                          name={emp.fullName}
                          photoUrl={emp.photoUrl}
                          sizeClass="w-9 h-9"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {emp.fullName}
                            </span>
                            <span className="text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md">
                              {emp.positionLabel}
                            </span>
                            {paidRec && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                                <CheckCircle2 className="w-3 h-3" />
                                ຈ່າຍແລ້ວ ({paidRec.paidDate})
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-600 font-mono tabular-nums">
                            ເງິນເດືອນ: {formatMoney(emp.monthlySalary, activeCurrency)}
                            {paidRec && (
                              <span className="font-sans text-slate-500 ml-2">
                                · ຢັ້ງຢືນໂດຍ: <strong className="text-slate-800">{paidRec.verifiedByName}</strong>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => openPaySalaryModal(emp)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl cursor-pointer ${
                            paidRec
                              ? 'border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50'
                              : 'bg-gradient-to-r from-teal-700 to-emerald-600 text-white hover:from-teal-800 hover:to-emerald-700'
                          }`}
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>{paidRec ? 'ຈ່າຍເພີ່ມ / ໂບນັດ' : 'ກົດຈ່າຍເງິນເດືອນ'}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Payroll History Log */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900">
                ປະຫວັດການຈ່າຍເງິນເດືອນ ({sortedPayrollHistory.length})
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPayrollHistoryFilterMonth('all')}
                  className={`px-2.5 py-1 text-xs rounded-lg border cursor-pointer ${
                    payrollHistoryFilterMonth === 'all'
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  ທຸກເດືອນ
                </button>
                <button
                  type="button"
                  onClick={() => setPayrollHistoryFilterMonth(payrollMonth)}
                  className={`px-2.5 py-1 text-xs rounded-lg border font-mono cursor-pointer ${
                    payrollHistoryFilterMonth === payrollMonth
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  ສະເພາະ {payrollMonth}
                </button>
              </div>
            </div>

            {sortedPayrollHistory.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                ຍັງບໍ່ມີປະຫວັດການຈ່າຍເງິນເດືອນ
              </div>
            ) : (
              <DragScrollContainer>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="text-left px-4 py-3 font-medium">ວັນທີ່ຈ່າຍ</th>
                      <th className="text-left px-4 py-3 font-medium">ປະຈຳເດືອນ</th>
                      <th className="text-left px-4 py-3 font-medium">ຊື່ພະນັກງານ</th>
                      <th className="text-left px-4 py-3 font-medium">ຕຳແໜ່ງ</th>
                      <th className="text-left px-4 py-3 font-medium">ຊ່ອງທາງ</th>
                      <th className="text-left px-4 py-3 font-medium">ຜູ້ຢັ້ງຢືນ</th>
                      <th className="text-right px-4 py-3 font-medium">ຈຳນວນເງິນ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sortedPayrollHistory.map((rec) => {
                      const matchedEmp = employees.find((e) => e.id === rec.employeeId);
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                            {rec.paidDate}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-teal-800 whitespace-nowrap">
                            {rec.monthKey}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">
                            <div className="flex items-center gap-2">
                              <PersonAvatar
                                name={rec.employeeName}
                                photoUrl={matchedEmp?.photoUrl}
                                sizeClass="w-7 h-7"
                              />
                              <span>{rec.employeeName}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{rec.positionLabel}</td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {PAYMENT_METHOD_LABELS[rec.paymentMethod]}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-emerald-800">
                            {rec.verifiedByName}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-rose-700 tabular-nums whitespace-nowrap">
                            {formatMoney(rec.amount, activeCurrency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </DragScrollContainer>
            )}
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 4: PERMISSIONS & GMAIL ACCESS MATRIX   */}
      {/* ========================================== */}
      {subTab === 'permissions' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50 via-white to-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Crown className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                {isOwner ? (
                  <>
                    <div className="font-bold text-slate-900">
                      ການມອບສິດເຈົ້າຂອງໂຮງແຮມ &amp; ພະນັກງານ (ຜູ້ພັດທະນາລະບົບ)
                    </div>
                    <p className="text-slate-600">
                      ເມື່ອທ່ານແຕ່ງຕັ້ງ Admin ແລະ ເລືອກສະແດງເປັນ <strong>&quot;ເຈົ້າຂອງໂຮງແຮມ&quot;</strong>, ລະບົບຈະສະແດງຊື່ຂອງ Admin ຜູ້ນັ້ນເປັນເຈົ້າຂອງໂຮງແຮມ ແລະ <strong>ເຊື່ອງບັນຊີຜູ້ພັດທະນາລະບົບ ({BOOTSTRAPPED_ADMIN_EMAIL})</strong> ຈາກໜ້າຈໍຂອງທຸກຄົນ.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="font-bold text-slate-900">
                      {selfAdminRecord?.roleLabel ||
                        (selfAdminRecord?.displayAsOwner !== false
                          ? 'ເຈົ້າຂອງໂຮງແຮມ'
                          : 'ຜູ້ບໍລິຫານ (Admin)')}
                      :{' '}
                      <span className="text-teal-800">
                        {selfAdminRecord?.displayName || userName}
                      </span>
                    </div>
                    <p className="text-slate-600">
                      ໂຄງສ້າງລຳດັບສິດ: <strong>ເຈົ້າຂອງໂຮງແຮມ</strong> →{' '}
                      <strong>4 ຕຳແໜ່ງງານຫຼັກ</strong> (ຜູ້ຈັດການ, ເຄົາເຕີ, ຄົວ/ບູລະນະ). ພະນັກງານທີ່ບໍ່ມີ Gmail ສາມາດບັນທຶກໃນທະບຽນພະນັກງານໂດຍບໍ່ຕ້ອງໃສ່ອີເມວໄດ້.
                    </p>
                  </>
                )}
                {syncAccessNotice && (
                  <div className="inline-flex items-center gap-1.5 text-emerald-800 font-semibold pt-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{syncAccessNotice}</span>
                  </div>
                )}
                {permActionError && (
                  <div className="text-rose-700 font-medium pt-0.5">{permActionError}</div>
                )}
              </div>
            </div>

            {isAdmin && (
              <button
                type="button"
                disabled={syncingAllAccess}
                onClick={() => void handleManualSyncAllAccess()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-700 text-white text-xs font-semibold rounded-xl hover:bg-teal-800 disabled:opacity-60 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingAllAccess ? 'animate-spin' : ''}`} />
                <span>
                  {syncingAllAccess
                    ? 'ກຳລັງຊິ້ງຂໍ້ມູນ...'
                    : 'ຊິ້ງສິດຂໍ້ມູນໃຫ້ພະນັກງານທຸກຄົນ'}
                </span>
              </button>
            )}
          </div>

          {!isAdmin ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-600 space-y-1">
              <Shield className="w-6 h-6 text-teal-700 mx-auto mb-1" />
              <div className="font-semibold text-slate-900">
                ສະເພາະເຈົ້າຂອງໂຮງແຮມ (Admin) ເທົ່ານັ້ນ
              </div>
              <p className="text-slate-500">
                ສິດການອະນຸມັດບັນຊີ Gmail ແລະ ກຳນົດສິດເມນູແມ່ນຈັດການໂດຍເຈົ້າຂອງໂຮງແຮມເທົ່ານັ້ນ.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Dedicated Section for Delegated Hotel Owner Admins (Only visible to bootstrapped developer) */}
              {isOwner && (
                <div className="bg-white border border-amber-200 rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-amber-100">
                    <div className="flex items-center gap-2">
                      <Crown className="w-4 h-4 text-amber-600" />
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          ເຈົ້າຂອງໂຮງແຮມ / ຜູ້ບໍລິຫານທີ່ໄດ້ຮັບສິດ ({delegatedAdmins.length})
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          ແກ້ໄຂຊື່ສະແດງ, ປ່ຽນ Admin ໃໝ່ ຫຼື ລົບສິດ Admin ອອກໄດ້ທັນທີ (ບັນຊີຜູ້ພັດທະນາຈະບໍ່ສະແດງໃຫ້ຜູ້ອື່ນເຫັນ)
                        </p>
                      </div>
                    </div>
                  </div>

                  {delegatedAdmins.length === 0 ? (
                    <div className="py-5 px-4 rounded-xl bg-amber-50/50 border border-dashed border-amber-200 text-center text-xs text-slate-600">
                      ຍັງບໍ່ທັນໄດ້ມອບສິດ Admin ໃຫ້ເຈົ້າຂອງໂຮງແຮມ. ໃຫ້ເຈົ້າຂອງໂຮງແຮມເຂົ້າສູ່ລະບົບດ້ວຍ Gmail ແລ້ວກົດ{' '}
                      <strong>&quot;ແຕ່ງຕັ້ງເປັນ Admin (ເຈົ້າຂອງໂຮງແຮມ)&quot;</strong> ໃນລາຍຊື່ດ້ານລຸ່ມ.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {delegatedAdmins.map((admin) => {
                        const userDoc = usersList.find((u) => u.uid === admin.uid);
                        const matchedEmp = employees.find(
                          (e) =>
                            (e.linkedUid && e.linkedUid === admin.uid) ||
                            (e.email &&
                              admin.email &&
                              e.email.toLowerCase() === admin.email.toLowerCase())
                        );
                        const avatarPhoto = matchedEmp?.photoUrl || userDoc?.photoURL || '';
                        const adminName = admin.displayName || userDoc?.displayName || admin.email;
                        const roleBadge =
                          admin.roleLabel ||
                          (admin.displayAsOwner !== false
                            ? 'ເຈົ້າຂອງໂຮງແຮມ'
                            : 'ຜູ້ບໍລິຫານ (Admin)');
                        const isBusy = staffBusyUid === admin.uid;

                        return (
                          <div
                            key={admin.uid}
                            className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/60 via-white to-teal-50/40 p-4 space-y-3 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <PersonAvatar
                                  name={adminName}
                                  photoUrl={avatarPhoto}
                                  sizeClass="w-10 h-10"
                                />
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2 font-semibold text-sm text-slate-900">
                                    <span>{adminName}</span>
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold">
                                      <Crown className="w-3 h-3" />
                                      {roleBadge}
                                    </span>
                                  </div>
                                  <div className="text-slate-500 font-mono mt-0.5 truncate">
                                    {admin.email}
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => openEditAdminModal(admin)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-teal-300 bg-white text-teal-900 rounded-lg hover:bg-teal-50 font-medium cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>ແກ້ໄຂ</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => openSwapAdminModal(admin)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-sky-300 bg-sky-50 text-sky-900 rounded-lg hover:bg-sky-100 font-medium cursor-pointer"
                                >
                                  <ArrowRightLeft className="w-3.5 h-3.5" />
                                  <span>ປ່ຽນ Admin ໃໝ່</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    setConfirmAdminActionUid(
                                      confirmAdminActionUid === admin.uid ? null : admin.uid
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-rose-200 bg-rose-50 text-rose-700 rounded-lg hover:bg-rose-100 font-medium cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>ລົບອອກ</span>
                                </button>
                              </div>
                            </div>

                            {confirmAdminActionUid === admin.uid && (
                              <div className="pt-2.5 border-t border-rose-200/80 flex flex-wrap items-center justify-between gap-2 bg-rose-50/70 rounded-lg p-2.5">
                                <span className="text-rose-900 font-medium">
                                  ເລືອກວິທີຈັດການ Admin &quot;{adminName}&quot;:
                                </span>
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      setStaffBusyUid(admin.uid);
                                      setPermActionError(null);
                                      try {
                                        await setAdminDelegation({
                                          targetUid: admin.uid,
                                          email: admin.email,
                                          displayName: adminName,
                                          makeAdmin: false,
                                          adminUid: uid,
                                          currentStaffList: staffList,
                                          currentAdminsList: adminsList,
                                        });
                                        setConfirmAdminActionUid(null);
                                      } catch (err) {
                                        setPermActionError(
                                          err instanceof Error ? err.message : 'ບໍ່ສາມາດປົດສິດໄດ້'
                                        );
                                      } finally {
                                        setStaffBusyUid(null);
                                      }
                                    }}
                                    className="px-2.5 py-1 bg-amber-600 text-white rounded-md font-semibold hover:bg-amber-700 cursor-pointer"
                                  >
                                    {isBusy ? 'ກຳລັງອັບເດດ...' : 'ປົດສິດ Admin (ເປັນພະນັກງານ)'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      setStaffBusyUid(admin.uid);
                                      setPermActionError(null);
                                      try {
                                        await deleteUserAccountRecord({
                                          targetUid: admin.uid,
                                          currentStaffList: staffList,
                                          currentAdminsList: adminsList,
                                        });
                                        setConfirmAdminActionUid(null);
                                      } catch (err) {
                                        setPermActionError(
                                          err instanceof Error ? err.message : 'ບໍ່ສາມາດລົບບັນຊີໄດ້'
                                        );
                                      } finally {
                                        setStaffBusyUid(null);
                                      }
                                    }}
                                    className="px-2.5 py-1 bg-rose-600 text-white rounded-md font-semibold hover:bg-rose-700 cursor-pointer"
                                  >
                                    {isBusy ? 'ກຳລັງລົບ...' : 'ລົບບັນຊີອອກຖາວອນ'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmAdminActionUid(null)}
                                    className="px-2.5 py-1 border border-slate-300 bg-white text-slate-700 rounded-md cursor-pointer"
                                  >
                                    ຍົກເລີກ
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-teal-700" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {isOwner
                          ? `ບັນຊີ Gmail ທີ່ເຂົ້າສູ່ລະບົບ & ກຳນົດສິດ (${visibleUsersList.length})`
                          : `ບັນຊີ Gmail ພະນັກງານ & ກຳນົດສິດ (${visibleUsersList.length})`}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {isOwner
                          ? 'ແກ້ໄຂຊື່, ແຕ່ງຕັ້ງເປັນ Admin (ເຈົ້າຂອງໂຮງແຮມ), ກຳນົດສິດພະນັກງານ ຫຼື ລົບບັນຊີອອກ'
                          : 'ອະນຸມັດພະນັກງານ, ແກ້ໄຂຊື່, ຕິກເລືອກເມນູທີ່ອະນຸຍາດ ຫຼື ລົບບັນຊີພະນັກງານ'}
                      </p>
                    </div>
                  </div>
                </div>

                {visibleUsersList.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    ຍັງບໍ່ມີລາຍຊື່ຜູ້ໃຊ້ອື່ນໃນລະບົບ
                  </div>
                ) : (
                  <div className="space-y-4">
                    {visibleUsersList.map((u) => {
                      const isOwnerRow =
                        u.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() ||
                        (isOwner && u.uid === uid);
                      const adminRec = delegatedAdmins.find((a) => a.uid === u.uid);
                      const isDelegatedAdmin =
                        !isOwnerRow && (Boolean(adminRec) || u.role === 'admin');
                      const isActiveStaff = staffList.some((s) => s.uid === u.uid && s.active);
                      const isBusy = staffBusyUid === u.uid;
                      const draft = getUserPermDraft(u);
                      const matchedEmp = employees.find(
                        (e) =>
                          (e.linkedUid && e.linkedUid === u.uid) ||
                          (e.email && u.email && e.email.toLowerCase() === u.email.toLowerCase())
                      );
                      const avatarPhoto = matchedEmp?.photoUrl || u.photoURL || '';
                      const isPresetPos = SYSTEM_ROLE_PRESETS.some((p) => p.code === draft.position);
                      const displayLabelName =
                        (isDelegatedAdmin ? adminRec?.displayName : undefined) ||
                        staffList.find((s) => s.uid === u.uid)?.displayName ||
                        u.displayName ||
                        u.email;

                      return (
                        <div
                          key={u.id}
                          className={`rounded-xl border p-4 space-y-3 text-xs ${
                            isOwnerRow
                              ? 'border-slate-300 bg-slate-50/80'
                              : isDelegatedAdmin
                              ? 'border-amber-300 bg-gradient-to-br from-amber-50/50 via-white to-teal-50/30'
                              : 'border-slate-200 bg-gradient-to-br from-slate-50/60 via-white to-teal-50/20'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <PersonAvatar
                                name={displayLabelName}
                                photoUrl={avatarPhoto}
                                sizeClass="w-10 h-10"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2 font-semibold text-sm text-slate-900">
                                  <span>{displayLabelName}</span>
                                  {isOwnerRow ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200 border border-slate-300 text-slate-800 text-[11px] font-semibold">
                                      <Shield className="w-3 h-3" />
                                      ຜູ້ພັດທະນາລະບົບ (ເຊື່ອງຈາກຜູ້ໃຊ້ອື່ນ)
                                    </span>
                                  ) : isDelegatedAdmin ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold">
                                      <Crown className="w-3 h-3" />
                                      {adminRec?.roleLabel ||
                                        (adminRec?.displayAsOwner !== false
                                          ? 'ເຈົ້າຂອງໂຮງແຮມ'
                                          : 'ຜູ້ບໍລິຫານ (Admin)')}
                                    </span>
                                  ) : isActiveStaff || u.role === 'staff' ? (
                                    <>
                                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-200 text-emerald-900 text-[11px] font-semibold">
                                        ອະນຸມັດແລ້ວ · {getPositionLabel(draft.position)}
                                      </span>
                                      <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                                          draft.assignedBuildingId &&
                                          draft.assignedBuildingId !== 'all'
                                            ? 'bg-sky-100 border-sky-300 text-sky-900'
                                            : 'bg-slate-100 border-slate-200 text-slate-700'
                                        }`}
                                      >
                                        {draft.assignedBuildingId &&
                                        draft.assignedBuildingId !== 'all' ? (
                                          <>
                                            <Lock className="w-3 h-3" />
                                            <span>
                                              {configuredBuildings.find(
                                                (b) => b.id === draft.assignedBuildingId
                                              )?.name || draft.assignedBuildingId}
                                            </span>
                                          </>
                                        ) : (
                                          <>
                                            <Building2 className="w-3 h-3" />
                                            <span>ທຸກຫຼັງ</span>
                                          </>
                                        )}
                                      </span>
                                    </>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-medium">
                                      ລໍຖ້າອະນຸມັດ
                                    </span>
                                  )}
                                </div>
                                <div className="text-slate-500 font-mono mt-0.5 truncate">
                                  {u.email}
                                </div>
                              </div>
                            </div>

                            {!isOwnerRow && (
                              <div className="flex flex-wrap items-center gap-2">
                                {isDelegatedAdmin && isOwner ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        openEditAdminModal(
                                          adminRec ?? {
                                            id: u.uid,
                                            uid: u.uid,
                                            email: u.email,
                                            displayName: displayLabelName,
                                            roleLabel: 'ເຈົ້າຂອງໂຮງແຮມ',
                                            displayAsOwner: true,
                                          }
                                        )
                                      }
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-teal-300 bg-white text-teal-900 rounded-lg hover:bg-teal-50 cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                      <span>ແກ້ໄຂ</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        openSwapAdminModal(
                                          adminRec ?? {
                                            id: u.uid,
                                            uid: u.uid,
                                            email: u.email,
                                            displayName: displayLabelName,
                                            roleLabel: 'ເຈົ້າຂອງໂຮງແຮມ',
                                            displayAsOwner: true,
                                          }
                                        )
                                      }
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-sky-300 bg-sky-50 text-sky-900 rounded-lg hover:bg-sky-100 cursor-pointer"
                                    >
                                      <ArrowRightLeft className="w-3.5 h-3.5" />
                                      <span>ປ່ຽນ Admin ໃໝ່</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        setConfirmDeleteUserUid(
                                          confirmDeleteUserUid === u.uid ? null : u.uid
                                        )
                                      }
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-rose-200 bg-rose-50 text-rose-700 rounded-lg hover:bg-rose-100 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>ລົບອອກ</span>
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => {
                                        setPermActionError(null);
                                        setEditUserModal({
                                          uid: u.uid,
                                          email: u.email,
                                          displayName: displayLabelName,
                                        });
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                      <span>ແກ້ໄຂຊື່</span>
                                    </button>

                                    {isOwner && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => openPromoteAdminModal(u)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-amber-300 bg-amber-50 text-amber-950 rounded-lg hover:bg-amber-100 font-medium cursor-pointer"
                                      >
                                        <Crown className="w-3.5 h-3.5" />
                                        <span>ແຕ່ງຕັ້ງເປັນ Admin (ເຈົ້າຂອງໂຮງແຮມ)</span>
                                      </button>
                                    )}

                                    {isActiveStaff || u.role === 'staff' ? (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={async () => {
                                          setStaffBusyUid(u.uid);
                                          try {
                                            await revokeStaffMember({
                                              targetUid: u.uid,
                                              currentStaffList: staffList,
                                              currentAdminsList: adminsList,
                                            });
                                          } finally {
                                            setStaffBusyUid(null);
                                          }
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-amber-200 bg-white text-amber-800 rounded-lg hover:bg-amber-50 cursor-pointer"
                                      >
                                        <UserMinus className="w-3.5 h-3.5" />
                                        <span>{isBusy ? 'ກຳລັງອັບເດດ...' : 'ຍົກເລີກສິດ'}</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={async () => {
                                          setStaffBusyUid(u.uid);
                                          try {
                                            await approveStaffMember({
                                              targetUid: u.uid,
                                              email: u.email,
                                              displayName: displayLabelName,
                                              position: draft.position,
                                              permissions: draft.permissions,
                                              assignedBuildingId: draft.assignedBuildingId,
                                              adminUid: uid,
                                              currentStaffList: staffList,
                                              currentAdminsList: adminsList,
                                            });
                                          } finally {
                                            setStaffBusyUid(null);
                                          }
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-700 text-white rounded-lg hover:bg-teal-800 cursor-pointer"
                                      >
                                        <UserCheck className="w-3.5 h-3.5" />
                                        <span>{isBusy ? 'ກຳລັງອັບເດດ...' : 'ອະນຸມັດເຂົ້າໃຊ້ລະບົບ'}</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        setConfirmDeleteUserUid(
                                          confirmDeleteUserUid === u.uid ? null : u.uid
                                        )
                                      }
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-rose-200 bg-white text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>ລົບອອກ</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>

                          {!isOwnerRow && confirmDeleteUserUid === u.uid && (
                            <div className="pt-2.5 border-t border-rose-200/80 flex flex-wrap items-center justify-between gap-2 bg-rose-50/70 rounded-lg p-2.5">
                              <span className="text-rose-900 font-medium">
                                ຢືນຢັນລົບບັນຊີ &quot;{displayLabelName}&quot; ({u.email}) ອອກຈາກລະບົບ?
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                {isDelegatedAdmin && isOwner && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      setStaffBusyUid(u.uid);
                                      setPermActionError(null);
                                      try {
                                        await setAdminDelegation({
                                          targetUid: u.uid,
                                          email: u.email,
                                          displayName: displayLabelName,
                                          makeAdmin: false,
                                          adminUid: uid,
                                          currentStaffList: staffList,
                                          currentAdminsList: adminsList,
                                        });
                                        setConfirmDeleteUserUid(null);
                                      } catch (err) {
                                        setPermActionError(
                                          err instanceof Error ? err.message : 'ບໍ່ສາມາດປົດສິດໄດ້'
                                        );
                                      } finally {
                                        setStaffBusyUid(null);
                                      }
                                    }}
                                    className="px-2.5 py-1 bg-amber-600 text-white rounded-md font-semibold hover:bg-amber-700 cursor-pointer"
                                  >
                                    ປົດເປັນພະນັກງານກ່ອນ
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    setStaffBusyUid(u.uid);
                                    setPermActionError(null);
                                    try {
                                      await deleteUserAccountRecord({
                                        targetUid: u.uid,
                                        currentStaffList: staffList,
                                        currentAdminsList: adminsList,
                                      });
                                      setConfirmDeleteUserUid(null);
                                    } catch (err) {
                                      setPermActionError(
                                        err instanceof Error ? err.message : 'ບໍ່ສາມາດລົບບັນຊີໄດ້'
                                      );
                                    } finally {
                                      setStaffBusyUid(null);
                                    }
                                  }}
                                  className="px-2.5 py-1 bg-rose-600 text-white rounded-md font-semibold hover:bg-rose-700 cursor-pointer"
                                >
                                  {isBusy ? 'ກຳລັງລົບ...' : 'ຢືນຢັນລົບຖາວອນ'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUserUid(null)}
                                  className="px-2.5 py-1 border border-slate-300 bg-white text-slate-700 rounded-md cursor-pointer"
                                >
                                  ຍົກເລີກ
                                </button>
                              </div>
                            </div>
                          )}

                          {!isOwnerRow && !isDelegatedAdmin && !(isActiveStaff || u.role === 'staff') && (
                            <div className="pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1">
                                <Building2 className="w-3.5 h-3.5 text-teal-700" />
                                ອາຄານ / ເຄົາເຕີທີ່ຮັບຜິດຊອບກ່ອນອະນຸມັດ:
                              </span>
                              <select
                                value={draft.assignedBuildingId || 'all'}
                                onChange={(e) =>
                                  setPermDrafts((prev) => ({
                                    ...prev,
                                    [u.uid]: {
                                      position: draft.position,
                                      permissions: draft.permissions,
                                      assignedBuildingId: e.target.value,
                                    },
                                  }))
                                }
                                className="px-2.5 py-1.5 text-[11px] font-semibold border border-sky-300 rounded-lg bg-sky-50/70 text-sky-950 cursor-pointer"
                              >
                                <option value="all">ທຸກຫຼັງ (ເບິ່ງລວມທັງໝົດ)</option>
                                {activeBuildingsList.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    ລັອກສະເພາະ: {b.name} ({b.counterLabel || b.code})
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {!isOwnerRow && !isDelegatedAdmin && (isActiveStaff || u.role === 'staff') && (
                            <div className="pt-3 border-t border-slate-200/80 space-y-3">
                              {/* Counter / Building Assignment */}
                              <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-2.5 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-[11px] text-sky-950">
                                  <Lock className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                                  <div>
                                    <div className="font-bold">
                                      ອາຄານ / ເຄົາເຕີທີ່ພະນັກງານຄົນນີ້ຮັບຜິດຊອບ
                                    </div>
                                    <div className="text-[10px] text-sky-800">
                                      ຖ້າເລືອກສະເພາະຫຼັງໃດໜຶ່ງ ພະນັກງານຄົນນີ້ຈະເຫັນ ແລະ ຈັດການໄດ້ສະເພາະຫຼັງນັ້ນເທົ່ານັ້ນ
                                    </div>
                                  </div>
                                </div>
                                <select
                                  value={draft.assignedBuildingId || 'all'}
                                  onChange={(e) =>
                                    setPermDrafts((prev) => ({
                                      ...prev,
                                      [u.uid]: {
                                        position: draft.position,
                                        permissions: draft.permissions,
                                        assignedBuildingId: e.target.value,
                                      },
                                    }))
                                  }
                                  className="px-3 py-1.5 text-xs font-bold border border-sky-300 rounded-lg bg-white text-sky-950 cursor-pointer"
                                >
                                  <option value="all">ທຸກຫຼັງ (ເບິ່ງລວມທັງໝົດ)</option>
                                  {activeBuildingsList.map((b) => (
                                    <option key={b.id} value={b.id}>
                                      ລັອກສະເພາະ: {b.name} ({b.counterLabel || b.code})
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="space-y-1.5">
                                <div className="text-[11px] font-medium text-slate-600">
                                  ເລືອກຊຸດສິດຕາມຕຳແໜ່ງຫຼັກ (4 ຕຳແໜ່ງ) ຫຼື ເລືອກເມນູເອງ:
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {SYSTEM_ROLE_PRESETS.map((preset) => {
                                    const selected = draft.position === preset.code;
                                    return (
                                      <button
                                        key={preset.code}
                                        type="button"
                                        onClick={() =>
                                          setPermDrafts((prev) => ({
                                            ...prev,
                                            [u.uid]: {
                                              position: preset.code,
                                              permissions: [...preset.defaultPermissions],
                                              assignedBuildingId: draft.assignedBuildingId,
                                            },
                                          }))
                                        }
                                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
                                          selected
                                            ? 'bg-teal-700 border-teal-800 text-white'
                                            : 'bg-white border-slate-200 text-slate-700 hover:border-teal-400'
                                        }`}
                                      >
                                        {preset.label}
                                      </button>
                                    );
                                  })}

                                  <select
                                    value={draft.position}
                                    onChange={(e) => {
                                      const nextPos = e.target.value;
                                      const preset =
                                        SYSTEM_ROLE_PRESETS.find((p) => p.code === nextPos) ??
                                        EMPLOYEE_POSITIONS.find((p) => p.code === nextPos);
                                      setPermDrafts((prev) => ({
                                        ...prev,
                                        [u.uid]: {
                                          position: nextPos,
                                          permissions: preset
                                            ? [...preset.defaultPermissions]
                                            : draft.permissions,
                                          assignedBuildingId: draft.assignedBuildingId,
                                        },
                                      }));
                                    }}
                                    className={`px-2.5 py-1.5 text-[11px] border rounded-lg bg-white font-medium ${
                                      !isPresetPos
                                        ? 'border-teal-500 text-teal-900'
                                        : 'border-slate-300 text-slate-700'
                                    }`}
                                  >
                                    {EMPLOYEE_POSITIONS.map((p) => (
                                      <option key={p.code} value={p.code}>
                                        {p.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              <div>
                                <div className="text-[11px] font-medium text-slate-600 mb-2">
                                  ສິດເຂົ້າເຖິງເມນູຕ່າງໆ (ຕິກເພື່ອກຳນົດເມນູທີ່ເຫັນ ແລະ ໃຊ້ງານ):
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                  {ALL_NAV_TABS.map((tabKey) => {
                                    const checked = draft.permissions.includes(tabKey);
                                    return (
                                      <label
                                        key={tabKey}
                                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer ${
                                          checked
                                            ? 'bg-teal-50 border-teal-300 text-teal-950 font-semibold'
                                            : 'bg-white border-slate-200 text-slate-600'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={(e) => {
                                            const nextPerms = e.target.checked
                                              ? Array.from(new Set([...draft.permissions, tabKey]))
                                              : draft.permissions.filter((t) => t !== tabKey);
                                            setPermDrafts((prev) => ({
                                              ...prev,
                                              [u.uid]: {
                                                position: draft.position,
                                                permissions:
                                                  nextPerms.length > 0 ? nextPerms : ['dashboard'],
                                                assignedBuildingId: draft.assignedBuildingId,
                                              },
                                            }));
                                          }}
                                        />
                                        <span className="truncate">{NAV_TAB_LABELS[tabKey]}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>

                              <div className="flex items-center justify-end gap-3">
                                {permSavedUid === u.uid && (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                    <Check className="w-3.5 h-3.5" />
                                    ບັນທຶກ &amp; ຊິ້ງຂໍ້ມູນສຳເລັດແລ້ວ
                                  </span>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    setStaffBusyUid(u.uid);
                                    try {
                                      await updateStaffPermissions({
                                        targetUid: u.uid,
                                        position: draft.position,
                                        permissions: draft.permissions,
                                        assignedBuildingId: draft.assignedBuildingId,
                                        currentStaffList: staffList,
                                        currentAdminsList: adminsList,
                                      });
                                      setPermSavedUid(u.uid);
                                      setTimeout(() => setPermSavedUid(null), 2500);
                                    } finally {
                                      setStaffBusyUid(null);
                                    }
                                  }}
                                  className="px-3.5 py-1.5 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800 cursor-pointer"
                                >
                                  {isBusy ? 'ກຳລັງບັນທຶກ & ຊິ້ງ...' : 'ບັນທຶກສິດການນຳໃຊ້'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Draggable Modal: Add / Edit Employee */}
      <DraggableModal
        open={showEmpModal}
        onClose={() => setShowEmpModal(false)}
        title={editingEmp ? `ແກ້ໄຂຂໍ້ມູນພະນັກງານ: ${editingEmp.fullName}` : 'ເພີ່ມປະຫວັດພະນັກງານໃໝ່'}
        subtitle="ບັນທຶກຕຳແໜ່ງ, ເພດ, ເບີໂທ, ພະນັກງານໃໝ່/ເກົ່າ ແລະ ອັດຕາເງິນເດືອນ"
        icon={<Users className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-lg"
        headerClassName="bg-gradient-to-r from-teal-50 via-white to-emerald-50"
      >
        <form onSubmit={(e) => void handleSaveEmployee(e)} className="p-6 space-y-3.5">
          {/* Employee Avatar Upload / URL */}
          <div className="flex items-center gap-3.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70">
            <PersonAvatar
              name={empFullName || 'ພະນັກງານ'}
              photoUrl={empPhotoUrl}
              sizeClass="w-14 h-14"
            />
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setPhotoError(null);
                    setPhotoUploading(true);
                    try {
                      const resized = await resizeImageToDataUrl(file, 180, 0.78);
                      setEmpPhotoUrl(resized);
                    } catch (err) {
                      setPhotoError(err instanceof Error ? err.message : 'ອັບໂຫຼດຮູບບໍ່ສຳເລັດ');
                    } finally {
                      setPhotoUploading(false);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={photoUploading}
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-teal-700" />
                  <span>{photoUploading ? 'ກຳລັງຢໍ່ຮູບ...' : 'ເລືອກຮູບພະນັກງານ'}</span>
                </button>
                {empPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setEmpPhotoUrl('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-rose-200 bg-white text-rose-700 rounded-lg text-xs hover:bg-rose-50 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>ລຶບຮູບ</span>
                  </button>
                )}
              </div>
              <input
                type="url"
                maxLength={150000}
                value={empPhotoUrl.startsWith('data:') ? '' : empPhotoUrl}
                onChange={(e) => setEmpPhotoUrl(e.target.value)}
                placeholder={
                  empPhotoUrl.startsWith('data:')
                    ? 'ຮູບຖືກອັບໂຫຼດຈາກເຄື່ອງແລ້ວ (ຫຼື ວາງລິ້ງຮູບໃໝ່)'
                    : 'ຫຼື ວາງລິ້ງຮູບພາບ (URL / Google Drive)...'
                }
                className="w-full px-2.5 py-1 text-[11px] border border-slate-200 rounded-lg bg-white"
              />
              {photoError && <div className="text-[11px] text-rose-600">{photoError}</div>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              ຊື່ ແລະ ນາມສະກຸນ *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={empFullName}
              onChange={(e) => setEmpFullName(e.target.value)}
              placeholder="ຊື່-ນາມສະກຸນພະນັກງານ"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ຕຳແໜ່ງງານ *</label>
              <select
                value={empPosCode}
                onChange={(e) => {
                  const nextCode = e.target.value;
                  setEmpPosCode(nextCode);
                  if (!editingEmp) {
                    setEmpSalary(getSalaryForPosition(nextCode));
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {EMPLOYEE_POSITIONS.map((pos) => (
                  <option key={pos.code} value={pos.code}>
                    {pos.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ເພດ</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEmpGender('female')}
                  className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    empGender === 'female'
                      ? 'bg-pink-50 border-pink-400 text-pink-900'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  ຍິງ
                </button>
                <button
                  type="button"
                  onClick={() => setEmpGender('male')}
                  className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    empGender === 'male'
                      ? 'bg-sky-50 border-sky-400 text-sky-900'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  ຊາຍ
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ເບີໂທ</label>
              <input
                type="text"
                maxLength={40}
                value={empPhone}
                onChange={(e) => setEmpPhone(e.target.value)}
                placeholder="020 xxxx xxxx"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ອີເມວ Gmail (ບໍ່ບັງຄັບ — ສະເພາະຜູ້ໃຊ້ລະບົບ)
              </label>
              <input
                type="email"
                maxLength={200}
                value={empEmail}
                onChange={(e) => setEmpEmail(e.target.value)}
                placeholder="ບໍ່ຈຳເປັນຕ້ອງໃສ່ ຖ້າບໍ່ມີ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີເຂົ້າເຮັດວຽກ</label>
              <input
                type="date"
                required
                value={empStartDate}
                onChange={(e) => setEmpStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ປະເພດພະນັກງານ</label>
              <select
                value={empType}
                onChange={(e) => setEmpType(e.target.value as EmploymentType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="new">ພະນັກງານໃໝ່</option>
                <option value="existing">ພະນັກງານເກົ່າ</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ເງິນເດືອນປະຈຳ *
              </label>
              <FormattedNumberInput
                min={0}
                required
                allowDecimal={activeCurrency === 'USD'}
                value={empSalary}
                onChange={setEmpSalary}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              ໝາຍເຫດ / ປະຫວັດເພີ່ມເຕີມ
            </label>
            <input
              type="text"
              maxLength={500}
              value={empNotes}
              onChange={(e) => setEmpNotes(e.target.value)}
              placeholder="ທີ່ຢູ່, ຄວາມສາມາດ, ກະວຽກ..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowEmpModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
            >
              ຍົກເລີກ
            </button>
            <button
              type="submit"
              disabled={empBusy}
              className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
            >
              {empBusy ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກຂໍ້ມູນພະນັກງານ'}
            </button>
          </div>
        </form>
      </DraggableModal>

      {/* Draggable Modal: Mark Employee Resigned */}
      <DraggableModal
        open={Boolean(resignTarget)}
        onClose={() => setResignTarget(null)}
        title="ຍ້າຍລາຍຊື່ພະນັກງານໄປແຟ້ມປະຫວັດ (ອອກແລ້ວ)"
        subtitle={
          resignTarget ? `${resignTarget.fullName} · ${resignTarget.positionLabel}` : undefined
        }
        icon={<Archive className="w-5 h-5 text-amber-700" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-amber-50 via-white to-orange-50"
      >
        <form onSubmit={(e) => void handleConfirmResign(e)} className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            ເມື່ອກົດຢືນຢັນ ລາຍຊື່ນີ້ຈະຍ້າຍອອກຈາກພະນັກງານປະຈຸບັນ ໄປເກັບໄວ້ໃນ{' '}
            <strong>&quot;ແຟ້ມປະຫວັດ / ອອກແລ້ວ&quot;</strong> ເພື່ອກວດສອບຍ້ອນຫຼັງໄດ້ຕະຫຼອດ.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີອອກວຽກ</label>
            <input
              type="date"
              required
              value={resignDate}
              onChange={(e) => setResignDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ເຫດຜົນການອອກ</label>
            <input
              type="text"
              maxLength={300}
              value={resignReason}
              onChange={(e) => setResignReason(e.target.value)}
              placeholder="ເຊັ່ນ: ລາອອກເອງ, ຍ້າຍບ່ອນຢູ່..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setResignTarget(null)}
              className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
            >
              ຍົກເລີກ
            </button>
            <button
              type="submit"
              disabled={empBusy}
              className="px-4 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 cursor-pointer"
            >
              {empBusy ? 'ກຳລັງຍ້າຍ...' : 'ຢືນຢັນວ່າອອກແລ້ວ'}
            </button>
          </div>
        </form>
      </DraggableModal>

      {/* Draggable Modal: One-Click Pay Salary */}
      <DraggableModal
        open={Boolean(payModalEmp)}
        onClose={() => setPayModalEmp(null)}
        title="ຢືນຢັນຈ່າຍເງິນເດືອນພະນັກງານ"
        subtitle={
          payModalEmp
            ? `${payModalEmp.fullName} · ${payModalEmp.positionLabel} (${payrollMonth})`
            : undefined
        }
        icon={<Wallet className="w-5 h-5 text-emerald-700" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-emerald-50 via-white to-teal-50"
      >
        {payModalEmp && (
          <form onSubmit={(e) => void handleConfirmPaySalary(e)} className="p-6 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ຈຳນວນເງິນທີ່ຈ່າຍ (ຄ່າເລີ່ມຕົ້ນຕາມຖານເງິນເດືອນ) *
              </label>
              <FormattedNumberInput
                min={1}
                required
                allowDecimal={activeCurrency === 'USD'}
                value={payAmount}
                onChange={setPayAmount}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີຈ່າຍ</label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ຊ່ອງທາງຈ່າຍ</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ຜູ້ຢັ້ງຢືນການຈ່າຍ (ໃຜຢັ້ງຢືນ) *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={payVerifier}
                onChange={(e) => setPayVerifier(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ໝາຍເຫດ</label>
              <input
                type="text"
                maxLength={300}
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="ເຊັ່ນ: ເງິນເດືອນ + ຄ່າລ່ວງເວລາ..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPayModalEmp(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="submit"
                disabled={payBusy}
                className="px-4 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
              >
                {payBusy ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນຈ່າຍເງິນເດືອນແລ້ວ'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Draggable Modal: Promote or Edit Admin (Hotel Owner) */}
      <DraggableModal
        open={Boolean(adminFormModal)}
        onClose={() => setAdminFormModal(null)}
        title={
          adminFormModal?.mode === 'promote'
            ? 'ແຕ່ງຕັ້ງ Admin / ເຈົ້າຂອງໂຮງແຮມ'
            : 'ແກ້ໄຂຂໍ້ມູນ Admin / ເຈົ້າຂອງໂຮງແຮມ'
        }
        subtitle={adminFormModal?.email}
        icon={<Crown className="w-5 h-5 text-amber-600" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-amber-50 via-white to-teal-50"
      >
        {adminFormModal && (
          <form onSubmit={(e) => void handleSubmitAdminForm(e)} className="p-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ຊື່ສະແດງ (ຊື່ເຈົ້າຂອງໂຮງແຮມ / Admin) *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={adminFormModal.displayName}
                onChange={(e) =>
                  setAdminFormModal((prev) =>
                    prev ? { ...prev, displayName: e.target.value } : null
                  )
                }
                placeholder="ເຊັ່ນ: ທ່ານ ບຸນມີ ໄຊຍະວົງ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200 bg-amber-50/60 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={adminFormModal.displayAsOwner}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAdminFormModal((prev) =>
                    prev
                      ? {
                          ...prev,
                          displayAsOwner: checked,
                          roleLabel: checked ? 'ເຈົ້າຂອງໂຮງແຮມ' : 'ຜູ້ບໍລິຫານ (Admin)',
                        }
                      : null
                  );
                }}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-slate-900">
                  ສະແດງຕຳແໜ່ງເປັນ &quot;ເຈົ້າຂອງໂຮງແຮມ&quot;
                </div>
                <div className="text-slate-600 mt-0.5">
                  ເມື່ອ Admin ຜູ້ນີ້ເຂົ້າສູ່ລະບົບ ຈະເຫັນຊື່ ແລະ ຕຳແໜ່ງຂອງຕົນເອງເປັນເຈົ້າຂອງໂຮງແຮມ ແລະ ບໍ່ເຫັນອີເມວຜູ້ພັດທະນາລະບົບ.
                </div>
              </div>
            </label>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ປ້າຍຊື່ຕຳແໜ່ງ (Role Label)
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={adminFormModal.roleLabel}
                onChange={(e) =>
                  setAdminFormModal((prev) =>
                    prev ? { ...prev, roleLabel: e.target.value } : null
                  )
                }
                placeholder="ເຈົ້າຂອງໂຮງແຮມ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAdminFormModal(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="submit"
                disabled={adminFormBusy}
                className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                {adminFormBusy ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກຂໍ້ມູນ Admin'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Draggable Modal: Swap / Replace Admin */}
      <DraggableModal
        open={Boolean(swapAdminModal)}
        onClose={() => setSwapAdminModal(null)}
        title="ປ່ຽນ Admin / ເຈົ້າຂອງໂຮງແຮມໃໝ່"
        subtitle={
          swapAdminModal
            ? `ປ່ຽນແທນ: ${swapAdminModal.oldAdminName} (${swapAdminModal.oldAdminEmail})`
            : undefined
        }
        icon={<ArrowRightLeft className="w-5 h-5 text-sky-700" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-sky-50 via-white to-teal-50"
      >
        {swapAdminModal && (
          <form onSubmit={(e) => void handleSubmitSwapAdmin(e)} className="p-6 space-y-4">
            {swapCandidates.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                ຍັງບໍ່ມີບັນຊີ Gmail ອື່ນທີ່ເຄີຍເຂົ້າສູ່ລະບົບ. ໃຫ້ Admin ຄົນໃໝ່ກົດເຂົ້າສູ່ລະບົບດ້ວຍ Gmail ຂອງເຂົາເຈົ້າຢູ່ໜ້າເວັບກ່ອນ ແລ້ວຈຶ່ງກັບມາເລືອກປ່ຽນ Admin ທີ່ນີ້.
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ເລືອກບັນຊີ Gmail ທີ່ຈະແຕ່ງຕັ້ງເປັນ Admin ໃໝ່ *
                  </label>
                  <select
                    required
                    value={swapTargetUid}
                    onChange={(e) => {
                      const nextUid = e.target.value;
                      setSwapTargetUid(nextUid);
                      const picked = swapCandidates.find((c) => c.uid === nextUid);
                      if (picked) {
                        setSwapDisplayName(picked.displayName || '');
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {swapCandidates.map((c) => (
                      <option key={c.uid} value={c.uid}>
                        {(c.displayName || c.email) + ' (' + c.email + ')'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ຊື່ສະແດງຂອງ Admin ໃໝ່ *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={swapDisplayName}
                    onChange={(e) => setSwapDisplayName(e.target.value)}
                    placeholder="ເຊັ່ນ: ທ່ານ ສົມພອນ (ເຈົ້າຂອງໂຮງແຮມ)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={swapDisplayAsOwner}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSwapDisplayAsOwner(checked);
                      setSwapRoleLabel(checked ? 'ເຈົ້າຂອງໂຮງແຮມ' : 'ຜູ້ບໍລິຫານ (Admin)');
                    }}
                  />
                  <span>ສະແດງ Admin ໃໝ່ເປັນ &quot;ເຈົ້າຂອງໂຮງແຮມ&quot;</span>
                </label>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ປ້າຍຊື່ຕຳແໜ່ງ (Role Label)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={swapRoleLabel}
                    onChange={(e) => setSwapRoleLabel(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <label className="flex items-start gap-2 p-3 rounded-xl border border-rose-200 bg-rose-50/50 text-xs text-rose-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={swapRemoveOldUser}
                    onChange={(e) => setSwapRemoveOldUser(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    ລົບບັນຊີ Admin ເກົ່າ ({swapAdminModal.oldAdminEmail}) ອອກຈາກລາຍຊື່ຜູ້ໃຊ້ຖາວອນ (ຖ້າບໍ່ຕິກ ຈະຖອນສິດເປັນລໍຖ້າອະນຸມັດ)
                  </span>
                </label>
              </>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSwapAdminModal(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
              >
                ປິດ
              </button>
              {swapCandidates.length > 0 && (
                <button
                  type="submit"
                  disabled={swapBusy || !swapTargetUid}
                  className="px-4 py-2 text-xs font-semibold bg-sky-700 text-white rounded-lg hover:bg-sky-800 disabled:opacity-60 cursor-pointer"
                >
                  {swapBusy ? 'ກຳລັງປ່ຽນ Admin...' : 'ຢືນຢັນປ່ຽນ Admin ໃໝ່'}
                </button>
              )}
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Draggable Modal: Edit User / Staff Display Name */}
      <DraggableModal
        open={Boolean(editUserModal)}
        onClose={() => setEditUserModal(null)}
        title="ແກ້ໄຂຊື່ຜູ້ໃຊ້ / ພະນັກງານ"
        subtitle={editUserModal?.email}
        icon={<Edit3 className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-teal-50 via-white to-emerald-50"
      >
        {editUserModal && (
          <form onSubmit={(e) => void handleSubmitEditUser(e)} className="p-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ຊື່ສະແດງໃນລະບົບ *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={editUserModal.displayName}
                onChange={(e) =>
                  setEditUserModal((prev) =>
                    prev ? { ...prev, displayName: e.target.value } : null
                  )
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditUserModal(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="submit"
                disabled={editUserBusy}
                className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                {editUserBusy ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກຊື່ໃໝ່'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      <HotelQrModal
        open={showOwnerQrModal}
        onClose={() => setShowOwnerQrModal(false)}
        hotelName={hotelName}
        allowOwnerShare
        initialQrMode="owner"
      />
    </div>
  );
}
