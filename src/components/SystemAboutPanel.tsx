import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { addDaysISO, getTodayISO } from '../types/hotel';
import {
  buildInstallLockConfigJson,
  computeWarningDays,
  generateRandomSaltHex,
  getCurrentProjectId,
  hashSecretPBKDF2,
  parseSpecificDaysInput,
  saveSystemLicense,
  verifyInstallAuthorizationCode,
  verifySecretPBKDF2,
  type EvaluatedLicenseState,
  type LicenseMode,
  type LicenseWarningMode,
  type SystemLicenseDoc,
} from '../lib/licenseService';
import { DraggableModal } from './DraggableModal';

interface SystemAboutPanelProps {
  licenseDoc: SystemLicenseDoc | null;
  evaluated: EvaluatedLicenseState;
  licensePermissionBlocked?: boolean;
  isAdmin: boolean;
  uid: string;
  hotelName?: string;
  onPreviewWarning?: () => void;
}

export function SystemAboutPanel({
  licenseDoc,
  evaluated,
  licensePermissionBlocked = false,
  isAdmin,
  uid,
  hotelName = 'Model App Hotel',
  onPreviewWarning,
}: SystemAboutPanelProps) {
  const projectId = getCurrentProjectId();

  // Creator Upgrade Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  // Passcode Gate State
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingNewPassHash, setPendingNewPassHash] = useState('');
  const [pendingNewPassSalt, setPendingNewPassSalt] = useState('');

  // License Config Form State
  const [mode, setMode] = useState<LicenseMode>('trial');
  const [startDate, setStartDate] = useState(getTodayISO());
  const [durationDays, setDurationDays] = useState(30);
  const [warningMode, setWarningMode] = useState<LicenseWarningMode>('interval');
  const [warningIntervalDays, setWarningIntervalDays] = useState(10);
  const [warningMaxCount, setWarningMaxCount] = useState(3);
  const [warningSpecificDays, setWarningSpecificDays] = useState<number[]>([20, 25]);
  const [specificDayDraft, setSpecificDayDraft] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [lastRenewedNote, setLastRenewedNote] = useState('');

  // Anti-Piracy Install Code State
  const [installLockEnabled, setInstallLockEnabled] = useState(false);
  const [newInstallCode, setNewInstallCode] = useState('');
  const [showInstallCode, setShowInstallCode] = useState(false);

  // Optional Creator Passcode Change State
  const [showChangePass, setShowChangePass] = useState(false);
  const [changePass1, setChangePass1] = useState('');
  const [changePass2, setChangePass2] = useState('');

  // Save Status
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  function syncDraftFromLicense() {
    const today = getTodayISO();
    setMode(licenseDoc?.mode ?? 'trial');
    setStartDate(licenseDoc?.startDate || today);
    setDurationDays(licenseDoc?.durationDays ?? 30);
    setWarningMode(licenseDoc?.warningMode ?? 'interval');
    setWarningIntervalDays(licenseDoc?.warningIntervalDays ?? 10);
    setWarningMaxCount(licenseDoc?.warningMaxCount ?? 3);
    setWarningSpecificDays(
      licenseDoc?.warningSpecificDays && licenseDoc.warningSpecificDays.length > 0
        ? [...licenseDoc.warningSpecificDays]
        : [20, 25]
    );
    setSpecificDayDraft('');
    setContactInfo(licenseDoc?.contactInfo || '');
    setLastRenewedNote(licenseDoc?.lastRenewedNote || '');
    setInstallLockEnabled(Boolean(licenseDoc?.installLockEnabled));
    setNewInstallCode('');
    setShowChangePass(false);
    setChangePass1('');
    setChangePass2('');
    setSaveError(null);
    setSaveSuccess(null);
  }

  function openUpgradeModal() {
    syncDraftFromLicense();
    setUnlocked(false);
    setPasscodeInput('');
    setConfirmPasscodeInput('');
    setShowPasscode(false);
    setAuthError(null);
    setPendingNewPassHash('');
    setPendingNewPassSalt('');
    setModalOpen(true);
  }

  function closeUpgradeModal() {
    if (saving) return;
    setModalOpen(false);
    setUnlocked(false);
    setPasscodeInput('');
    setConfirmPasscodeInput('');
  }

  async function handleVerifyOrInitPasscode(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const clean = passcodeInput.trim();

    if (!evaluated.hasCreatorPasscode) {
      if (clean.length < 4) {
        setAuthError('ກະລຸນາຕັ້ງລະຫັດຜູ້ສ້າງຢ່າງໜ້ອຍ 4 ຕົວອັກສອນ ຫຼື ຕົວເລກ');
        return;
      }
      if (clean !== confirmPasscodeInput.trim()) {
        setAuthError('ລະຫັດຢືນຢັນບໍ່ຕົງກັນ ກະລຸນາປ້ອນໃໝ່');
        return;
      }
      setAuthBusy(true);
      try {
        const salt = generateRandomSaltHex(16);
        const hash = await hashSecretPBKDF2(clean, salt);
        setPendingNewPassSalt(salt);
        setPendingNewPassHash(hash);
        setUnlocked(true);
      } finally {
        setAuthBusy(false);
      }
      return;
    }

    if (!clean) {
      setAuthError('ກະລຸນາປ້ອນລະຫັດຜູ້ສ້າງ');
      return;
    }
    setAuthBusy(true);
    try {
      const ok = await verifySecretPBKDF2(
        clean,
        licenseDoc?.creatorPassSalt || '',
        licenseDoc?.creatorPassHash || ''
      );
      if (!ok) {
        setAuthError('ລະຫັດຜູ້ສ້າງບໍ່ຖືກຕ້ອງ! ບໍ່ສາມາດເຂົ້າປັບປຸງລະບົບໄດ້');
        return;
      }
      setUnlocked(true);
    } finally {
      setAuthBusy(false);
    }
  }

  function handleQuickRenew(days: number) {
    const today = getTodayISO();
    setMode('trial');
    if (evaluated.isExpired || !licenseDoc || licenseDoc.mode === 'permanent') {
      setStartDate(today);
      setDurationDays(days);
      setLastRenewedNote(`ຕໍ່ອາຍຸ +${days} ວັນ (ເລີ່ມ ${today})`);
    } else {
      const nextDuration = Math.min(36500, Math.max(1, durationDays + days));
      setDurationDays(nextDuration);
      setLastRenewedNote(`ຕໍ່ອາຍຸເພີ່ມ +${days} ວັນ (ລວມ ${nextDuration} ວັນ)`);
    }
  }

  function handleAddSpecificDays() {
    const parsed = parseSpecificDaysInput(specificDayDraft, Math.max(1, durationDays - 1));
    if (parsed.length === 0) return;
    const merged = Array.from(new Set([...warningSpecificDays, ...parsed]))
      .sort((a, b) => a - b)
      .slice(0, 30);
    setWarningSpecificDays(merged);
    setSpecificDayDraft('');
  }

  function handleRemoveSpecificDay(dayToRemove: number) {
    setWarningSpecificDays((prev) => prev.filter((d) => d !== dayToRemove));
  }

  const previewWarningDays = useMemo(
    () =>
      computeWarningDays({
        mode,
        durationDays,
        warningMode,
        warningIntervalDays,
        warningMaxCount,
        warningSpecificDays,
      }),
    [mode, durationDays, warningMode, warningIntervalDays, warningMaxCount, warningSpecificDays]
  );

  const previewExpiryDate = useMemo(
    () => addDaysISO(startDate, Math.max(1, Math.floor(durationDays || 1))),
    [startDate, durationDays]
  );

  async function handleSaveLicense(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    if (!isAdmin) {
      setSaveError(
        'ບັນຊີປັດຈຸບັນບໍ່ແມ່ນ Admin — ກະລຸນາອອກຈາກລະບົບແລ້ວເຂົ້າດ້ວຍບັນຊີ Admin / ເຈົ້າຂອງ ເພື່ອບັນທຶກການຕໍ່ອາຍຸ'
      );
      return;
    }

    let finalPassHash = pendingNewPassHash || licenseDoc?.creatorPassHash || '';
    let finalPassSalt = pendingNewPassSalt || licenseDoc?.creatorPassSalt || '';

    if (showChangePass && changePass1.trim()) {
      if (changePass1.trim().length < 4) {
        setSaveError('ລະຫັດຜູ້ສ້າງໃໝ່ຕ້ອງມີຢ່າງໜ້ອຍ 4 ຕົວອັກສອນ ຫຼື ຕົວເລກ');
        return;
      }
      if (changePass1.trim() !== changePass2.trim()) {
        setSaveError('ລະຫັດຜູ້ສ້າງໃໝ່ທັງ 2 ຊ່ອງບໍ່ຕົງກັນ');
        return;
      }
      finalPassSalt = generateRandomSaltHex(16);
      finalPassHash = await hashSecretPBKDF2(changePass1.trim(), finalPassSalt);
    }

    if (!finalPassHash || !finalPassSalt) {
      setSaveError('ກະລຸນາຕັ້ງລະຫັດຜູ້ສ້າງກ່ອນບັນທຶກ');
      return;
    }

    let finalInstallHash = licenseDoc?.installCodeHash || '';
    let finalInstallSalt = licenseDoc?.installCodeSalt || '';

    if (newInstallCode.trim()) {
      if (newInstallCode.trim().length < 4) {
        setSaveError('ລະຫັດອະນຸຍາດຕິດຕັ້ງແອັບຕ້ອງມີຢ່າງໜ້ອຍ 4 ຕົວອັກສອນ ຫຼື ຕົວເລກ');
        return;
      }
      finalInstallSalt = generateRandomSaltHex(16);
      finalInstallHash = await hashSecretPBKDF2(newInstallCode.trim(), finalInstallSalt);
    }

    if (installLockEnabled && (!finalInstallHash || !finalInstallSalt)) {
      setSaveError('ກະລຸນາປ້ອນ "ລະຫັດລັບອະນຸຍາດຕິດຕັ້ງແອັບ" ກ່ອນເປີດໃຊ້ງານລະບົບປ້ອງກັນການລັກຕິດຕັ້ງ');
      return;
    }

    const combinedSpecificDays = specificDayDraft.trim()
      ? Array.from(
          new Set([
            ...warningSpecificDays,
            ...parseSpecificDaysInput(specificDayDraft, Math.max(1, durationDays)),
          ])
        ).sort((a, b) => a - b)
      : warningSpecificDays;

    setSaving(true);
    try {
      await saveSystemLicense(
        licenseDoc,
        {
          activated: true,
          mode,
          startDate,
          durationDays: Math.max(1, Math.min(36500, Math.floor(durationDays || 30))),
          warningMode,
          warningIntervalDays: Math.max(1, Math.min(365, Math.floor(warningIntervalDays || 10))),
          warningMaxCount: Math.max(0, Math.min(50, Math.floor(warningMaxCount || 0))),
          warningSpecificDays: combinedSpecificDays,
          creatorPassHash: finalPassHash,
          creatorPassSalt: finalPassSalt,
          installCodeHash: finalInstallHash,
          installCodeSalt: finalInstallSalt,
          installLockEnabled,
          boundProjectId: projectId,
          contactInfo,
          lastRenewedNote:
            lastRenewedNote.trim() ||
            (mode === 'permanent'
              ? `ຕັ້ງເປັນຖາວອນ (${getTodayISO()})`
              : `ອັບເດດອາຍຸ ${durationDays} ວັນ (${getTodayISO()})`),
        },
        uid
      );
      setNewInstallCode('');
      setShowChangePass(false);
      setChangePass1('');
      setChangePass2('');
      setPendingNewPassHash('');
      setPendingNewPassSalt('');
      setSaveSuccess('ບັນທຶກການປັບປຸງລະບົບ ແລະ ອາຍຸການໃຊ້ງານສຳເລັດແລ້ວ!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission')) {
        setSaveError(
          'ຍັງບໍ່ສາມາດບັນທຶກລົງ Firestore ໄດ້ (permission-denied) — ກະລຸນາກົດ Deploy firestore.rules ກ່ອນ 1 ຄັ້ງ'
        );
      } else {
        setSaveError(`ບໍ່ສາມາດບັນທຶກໄດ້: ${msg}`);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadInstallLockJson() {
    let hash = licenseDoc?.installCodeHash || '';
    let salt = licenseDoc?.installCodeSalt || '';
    if (newInstallCode.trim().length >= 4) {
      salt = generateRandomSaltHex(16);
      hash = await hashSecretPBKDF2(newInstallCode.trim(), salt);
    }
    if (!hash || !salt) {
      setSaveError('ກະລຸນາປ້ອນ ແລະ ບັນທຶກ "ລະຫັດລັບອະນຸຍາດຕິດຕັ້ງແອັບ" ກ່ອນດາວໂຫຼດຟາຍລັອກ');
      return;
    }
    const content = buildInstallLockConfigJson({
      enabled: true,
      installCodeHash: hash,
      installCodeSalt: salt,
      authorizedProjectId: projectId,
    });
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'installLockConfig.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const statusBadge = evaluated.isExpired
    ? {
        label: 'ໝົດອາຍຸການໃຊ້ງານແລ້ວ (ລັອກລະບົບ)',
        className: 'bg-rose-100 text-rose-800 border-rose-300',
        icon: ShieldAlert,
      }
    : evaluated.isPermanent
    ? {
        label: evaluated.configured ? 'ໃບອະນຸຍາດຖາວອນ (ບໍ່ຈຳກັດວັນ)' : 'ພ້ອມໃຊ້ງານ (ຍັງບໍ່ໄດ້ຕັ້ງກຳນົດວັນ)',
        className: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        icon: ShieldCheck,
      }
    : evaluated.activeWarningDay !== null
    ? {
        label: `ໃກ້ໝົດອາຍຸ · ຍັງເຫຼືອ ${evaluated.daysRemaining} ວັນ`,
        className: 'bg-amber-100 text-amber-900 border-amber-300',
        icon: AlertTriangle,
      }
    : {
        label: `ກຳລັງໃຊ້ງານ · ຍັງເຫຼືອ ${evaluated.daysRemaining} ວັນ`,
        className: 'bg-teal-100 text-teal-900 border-teal-300',
        icon: CheckCircle2,
      };

  const StatusIcon = statusBadge.icon;

  return (
    <div className="space-y-6" data-license-allow="true">
      {/* Main About System Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-700 to-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Info className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">ກ່ຽວກັບລະບົບ (About System)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {hotelName} — ລະບົບບໍລິຫານຈັດການໂຮງແຮມ &amp; ບັນຊີຄົບວົງຈອນ (v2.5)
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold ${statusBadge.className}`}
          >
            <StatusIcon className="w-4 h-4 shrink-0" />
            <span>{statusBadge.label}</span>
          </span>
        </div>

        {licensePermissionBlocked && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 leading-relaxed">
            <strong>ແຈ້ງເຕືອນ:</strong> ຖານຂໍ້ມູນ Firebase ຍັງບໍ່ທັນໄດ້ອັບເດດກົດ{' '}
            <code className="font-mono">firestore.rules</code> ເວີຊັນໃໝ່ສຳລັບ{' '}
            <code className="font-mono">systemLicense</code>. ກະລຸນາໄປແຖບ{' '}
            <strong>ຂໍ້ມູນໂຮງແຮມ &amp; ເວລາ ➔ ກົດ Deploy ອັດຕະໂນມັດ</strong> 1 ຄັ້ງ.
          </div>
        )}

        {/* License Status Summary Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-teal-700" />
              <span>ວັນທີເລີ່ມໃຊ້ງານ</span>
            </div>
            <div className="text-sm font-mono font-bold text-slate-900 mt-1">
              {evaluated.configured ? evaluated.startDate : '—'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>ວັນທີໝົດອາຍຸ</span>
            </div>
            <div
              className={`text-sm font-mono font-bold mt-1 ${
                evaluated.isExpired
                  ? 'text-rose-700'
                  : evaluated.isPermanent
                  ? 'text-emerald-700'
                  : 'text-slate-900'
              }`}
            >
              {evaluated.isPermanent ? 'ຖາວອນ (ບໍ່ໝົດອາຍຸ)' : evaluated.expiryDate}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-sky-600" />
              <span>ໄລຍະເວລາໃຊ້ງານ</span>
            </div>
            <div className="text-sm font-mono font-bold text-slate-900 mt-1">
              {evaluated.isPermanent
                ? 'ບໍ່ຈຳກັດ'
                : `${evaluated.daysUsed} / ${evaluated.durationDays} ວັນ (ເຫຼືອ ${evaluated.daysRemaining} ວັນ)`}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-indigo-600" />
              <span>ປ້ອງກັນການລັກຕິດຕັ້ງ</span>
            </div>
            <div className="text-sm font-bold text-slate-900 mt-1">
              {evaluated.installLockEnabled ? (
                <span className="text-emerald-700">ເປີດລັອກລະຫັດແລ້ວ</span>
              ) : (
                <span className="text-slate-500">ຍັງບໍ່ໄດ້ເປີດລັອກ</span>
              )}
            </div>
          </div>
        </div>

        {/* Warning Schedule & System Metadata */}
        <div className="rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-4 space-y-2 text-xs text-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>ໂຄງການຖານຂໍ້ມູນ (Project ID):</strong>{' '}
              <span className="font-mono text-teal-900">{projectId}</span>
            </span>
            {evaluated.lastRenewedNote && (
              <span className="text-[11px] text-slate-500">
                ບັນທຶກລ່າສຸດ: {evaluated.lastRenewedNote}
              </span>
            )}
          </div>

          {!evaluated.isPermanent && evaluated.warningDates.length > 0 && (
            <div className="pt-1">
              <span className="font-semibold text-slate-800">ຕາຕະລາງແຈ້ງເຕືອນ: </span>
              <span className="text-slate-600">
                {evaluated.warningMode === 'interval'
                  ? `ເຕືອນເປັນຮອບ ທຸກໆ ${evaluated.warningIntervalDays} ວັນ (${evaluated.warningMaxCount} ຄັ້ງ) ➔ `
                  : 'ກຳນົດວັນເຕືອນສະເພາະ ➔ '}
                {evaluated.warningDates.map((w) => `ວັນທີ ${w.day} (${w.date})`).join(', ')}
              </span>
            </div>
          )}

          {evaluated.contactInfo && (
            <div className="pt-1 text-teal-900 font-medium">
              ຕິດຕໍ່ຜູ້ພັດທະນາ / ຕໍ່ອາຍຸ: {evaluated.contactInfo}
            </div>
          )}
        </div>

        {/* Action Button: ປັບປຸງລະບົບ */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <p className="text-xs text-slate-500 max-w-xl">
            ປຸ່ມ <strong>&quot;ປັບປຸງລະບົບ&quot;</strong> ສະຫງວນໄວ້ສຳລັບຜູ້ສ້າງລະບົບເທົ່ານັ້ນ (ຕ້ອງໃສ່ລະຫັດຜູ້ສ້າງເພື່ອຕັ້ງອາຍຸການໃຊ້ງານ, ກຳນົດວັນແຈ້ງເຕືອນ, ຕໍ່ອາຍຸ ຫຼື ຕັ້ງລະຫັດປ້ອງກັນການລັກຕິດຕັ້ງ).
          </p>
          <button
            type="button"
            data-license-allow="true"
            onClick={openUpgradeModal}
            className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer ${
              evaluated.isExpired
                ? 'bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-700 hover:to-amber-700 text-white animate-pulse'
                : 'bg-gradient-to-r from-teal-700 to-emerald-600 hover:from-teal-800 hover:to-emerald-700 text-white'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>ປັບປຸງລະບົບ</span>
          </button>
        </div>
      </div>

      {/* Creator Protected Modal: ປັບປຸງລະບົບ */}
      <DraggableModal
        open={modalOpen}
        onClose={closeUpgradeModal}
        title="ປັບປຸງລະບົບ & ຕໍ່ອາຍຸການໃຊ້ງານ (Creator Only)"
        subtitle={
          unlocked
            ? 'ປົດລັອກສິດຜູ້ສ້າງແລ້ວ — ຕັ້ງຄ່າອາຍຸການໃຊ້ງານ, ການແຈ້ງເຕືອນ ແລະ ລະຫັດປ້ອງກັນການຕິດຕັ້ງ'
            : evaluated.hasCreatorPasscode
            ? 'ກະລຸນາໃສ່ລະຫັດຜູ້ສ້າງເພື່ອປົດລັອກ'
            : 'ຕັ້ງລະຫັດຜູ້ສ້າງຄັ້ງທຳອິດ (ເຂົ້າລະຫັດຄວາມປອດໄພ)'
        }
        icon={unlocked ? <Unlock className="w-5 h-5 text-emerald-700" /> : <Lock className="w-5 h-5 text-amber-700" />}
        maxWidthClass={unlocked ? 'max-w-2xl' : 'max-w-md'}
        headerClassName="bg-gradient-to-r from-teal-50 via-white to-amber-50"
        allowWhenLicenseExpired
      >
        <div data-license-allow="true">
          {!unlocked ? (
            <form onSubmit={(e) => void handleVerifyOrInitPasscode(e)} className="p-6 space-y-4">
              {!evaluated.hasCreatorPasscode ? (
                <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-950 leading-relaxed">
                  <strong>ຄັ້ງທຳອິດ:</strong> ຍັງບໍ່ທັນໄດ້ຕັ້ງ <strong>ລະຫັດຜູ້ສ້າງ</strong>. ກະລຸນາກຳນົດລະຫັດລັບຂອງທ່ານດ້ານລຸ່ມ (ລະບົບຈະເຂົ້າລະຫັດແບບ PBKDF2-SHA256 ບໍ່ເກັບລະຫັດຕົວຈິງໄວ້ໃນໂຄ້ດ ເພື່ອບໍ່ໃຫ້ຄົນອື່ນເດົາ ຫຼື ເປີດເບິ່ງໄດ້).
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
                  ກະລຸນາປ້ອນ <strong>ລະຫັດຜູ້ສ້າງ</strong> ເພື່ອເຂົ້າໄປຕັ້ງຄ່າຈຳນວນວັນໃຊ້ງານ, ກຳນົດວັນເຕືອນ, ຫຼື ຕໍ່ອາຍຸແອັບ.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {evaluated.hasCreatorPasscode ? 'ລະຫັດຜູ້ສ້າງ *' : 'ຕັ້ງລະຫັດຜູ້ສ້າງໃໝ່ *'}
                </label>
                <div className="relative">
                  <input
                    type={showPasscode ? 'text' : 'password'}
                    required
                    autoFocus
                    value={passcodeInput}
                    onChange={(e) => {
                      setPasscodeInput(e.target.value);
                      setAuthError(null);
                    }}
                    placeholder="ປ້ອນລະຫັດຜູ້ສ້າງ..."
                    className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasscode((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                    aria-label="ສະແດງ/ເຊື່ອງລະຫັດ"
                  >
                    {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {!evaluated.hasCreatorPasscode && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ຢືນຢັນລະຫັດຜູ້ສ້າງອີກຄັ້ງ *
                  </label>
                  <input
                    type={showPasscode ? 'text' : 'password'}
                    required
                    value={confirmPasscodeInput}
                    onChange={(e) => {
                      setConfirmPasscodeInput(e.target.value);
                      setAuthError(null);
                    }}
                    placeholder="ປ້ອນລະຫັດຜູ້ສ້າງອີກຄັ້ງ..."
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              )}

              {authError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                  {authError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeUpgradeModal}
                  className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-xl text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white rounded-xl disabled:opacity-60 cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>
                    {authBusy
                      ? 'ກຳລັງກວດສອບ...'
                      : evaluated.hasCreatorPasscode
                      ? 'ຢືນຢັນລະຫັດຜູ້ສ້າງ'
                      : 'ຕັ້ງລະຫັດ & ເຂົ້າຕັ້ງຄ່າ'}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void handleSaveLicense(e)} className="p-5 sm:p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {/* Quick Renewal Bar */}
              <div className="rounded-xl bg-gradient-to-r from-teal-50 via-emerald-50 to-sky-50 border border-teal-200 p-3.5 space-y-2">
                <div className="text-xs font-bold text-teal-950">ປຸ່ມຕໍ່ອາຍຸດ່ວນ:</div>
                <div className="flex flex-wrap gap-2">
                  {[15, 30, 90, 365].map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => handleQuickRenew(days)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-teal-300 text-teal-900 text-xs font-bold hover:bg-teal-100 cursor-pointer shadow-2xs"
                    >
                      +{days} ວັນ
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('permanent');
                      setLastRenewedNote(`ເປີດໃຊ້ງານຖາວອນ (${getTodayISO()})`);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer shadow-2xs ${
                      mode === 'permanent'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white border-emerald-300 text-emerald-900 hover:bg-emerald-50'
                    }`}
                  >
                    ຖາວອນ (ບໍ່ໝົດອາຍຸ)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('trial');
                      setStartDate(getTodayISO());
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                  >
                    ເລີ່ມນັບໃໝ່ຈາກມື້ນີ້
                  </button>
                </div>
              </div>

              {/* License Mode Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setMode('trial')}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    mode === 'trial'
                      ? 'border-teal-500 bg-teal-50/70 ring-1 ring-teal-500'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">ກຳນົດຈຳນວນວັນໃຊ້ງານ (ທົດລອງ / ຕໍ່ອາຍຸ)</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    ແຈ້ງເຕືອນຕາມກຳນົດ ແລະ ລັອກອັດຕະໂນມັດເມື່ອຄົບວັນ
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('permanent')}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    mode === 'permanent'
                      ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">ໃຊ້ງານຖາວອນ (Permanent)</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    ບໍ່ມີວັນໝົດອາຍຸ ແລະ ບໍ່ຂຶ້ນແຈ້ງເຕືອນ
                  </div>
                </button>
              </div>

              {mode === 'trial' && (
                <>
                  {/* Duration & Start Date */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ວັນທີເລີ່ມນັບອາຍຸ *
                      </label>
                      <input
                        type="date"
                        required
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ຈຳນວນວັນທີ່ໃຊ້ງານໄດ້ (ວັນ) *
                      </label>
                      <input
                        type="number"
                        required
                        min={1}
                        max={36500}
                        value={durationDays}
                        onChange={(e) =>
                          setDurationDays(Math.max(1, Math.min(36500, Math.floor(Number(e.target.value) || 1))))
                        }
                        className="w-full px-3 py-2 text-sm font-mono font-bold border border-slate-300 rounded-xl"
                      />
                    </div>
                  </div>

                  {/* Warning Mode Selector */}
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600" />
                        <span>ຮູບແບບການແຈ້ງເຕືອນກ່ອນໝົດອາຍຸ</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setWarningMode('interval')}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            warningMode === 'interval'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          ເຕືອນເປັນຮອບ (ທຸກໆ X ວັນ)
                        </button>
                        <button
                          type="button"
                          onClick={() => setWarningMode('specific_days')}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            warningMode === 'specific_days'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          ກຳນົດວັນເຕືອນສະເພາະ (ເຊັ່ນ: 20, 25)
                        </button>
                      </div>
                    </div>

                    {warningMode === 'interval' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            ເຕືອນທຸກໆ (ຈັກວັນ)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={warningIntervalDays}
                            onChange={(e) =>
                              setWarningIntervalDays(
                                Math.max(1, Math.min(365, Math.floor(Number(e.target.value) || 1)))
                              )
                            }
                            className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            ຈຳນວນຄັ້ງທີ່ເຕືອນ (ຄັ້ງ)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={warningMaxCount}
                            onChange={(e) =>
                              setWarningMaxCount(
                                Math.max(0, Math.min(50, Math.floor(Number(e.target.value) || 0)))
                              )
                            }
                            className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={specificDayDraft}
                            onChange={(e) => setSpecificDayDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddSpecificDays();
                              }
                            }}
                            placeholder="ປ້ອນວັນທີເຕືອນ ເຊັ່ນ: 20, 25 ຫຼື 15, 22, 28"
                            className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-xl"
                          />
                          <button
                            type="button"
                            onClick={handleAddSpecificDays}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>ເພີ່ມວັນ</span>
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {warningSpecificDays.map((day) => (
                            <span
                              key={day}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-mono font-bold text-amber-950"
                            >
                              <span>ວັນທີ {day}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveSpecificDay(day)}
                                className="text-rose-500 hover:text-rose-700 cursor-pointer"
                                aria-label={`ລົບວັນທີ ${day}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                          {warningSpecificDays.length === 0 && (
                            <span className="text-[11px] text-slate-500">
                              ຍັງບໍ່ມີວັນເຕືອນ — ປ້ອນຕົວເລກດ້ານເທິງແລ້ວກົດ &quot;ເພີ່ມວັນ&quot;
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Live Preview of Trigger Days */}
                    <div className="rounded-xl bg-white border border-amber-200 p-3 text-[11px] space-y-1">
                      <div className="font-bold text-slate-800">
                        ສະຫຼຸບຕາຕະລາງ (ຄົບ {durationDays} ວັນ · ລັອກວັນທີ{' '}
                        <span className="font-mono text-rose-700">{previewExpiryDate}</span>):
                      </div>
                      <div className="text-slate-600">
                        {previewWarningDays.length > 0 ? (
                          <span>
                            ຈະແຈ້ງເຕືອນ {previewWarningDays.length} ຄັ້ງ:{' '}
                            {previewWarningDays
                              .map((d) => `ວັນທີ ${d} (${addDaysISO(startDate, d)})`)
                              .join(' · ')}
                          </span>
                        ) : (
                          <span>ບໍ່ມີການແຈ້ງເຕືອນລ່ວງໜ້າ (ລັອກເມື່ອຮອດວັນໝົດອາຍຸທັນທີ)</span>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Contact Info */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ຂໍ້ມູນຕິດຕໍ່ຜູ້ສ້າງ (ສະແດງໃນໜ້າແຈ້ງເຕືອນ &amp; ໝົດອາຍຸ)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  placeholder="ເຊັ່ນ: ຕິດຕໍ່ຕໍ່ອາຍຸແອັບ ໂທ / WhatsApp: 020 xxxx xxxx"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                />
              </div>

              {/* Anti-Piracy Install Authorization Section */}
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-indigo-700" />
                      <span>ລະຫັດລັບອະນຸຍາດຕິດຕັ້ງແອັບ (ປ້ອງກັນການລັກຕິດຕັ້ງເອງ)</span>
                    </div>
                    <p className="text-[11px] text-indigo-900/80 mt-0.5 leading-relaxed">
                      ເມື່ອເປີດໃຊ້ງານ, ຖ້າມີຄົນເອົາຟາຍໄປຕິດຕັ້ງເອງ ຫຼື ເຊື່ອມຖານຂໍ້ມູນໃໝ່ ໂດຍບໍ່ມີລະຫັດລັບນີ້ ຈະບໍ່ສາມາດຕິດຕັ້ງ ແລະ ເປີດໃຊ້ງານແອັບໄດ້.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-indigo-950 shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={installLockEnabled}
                      onChange={(e) => setInstallLockEnabled(e.target.checked)}
                      className="rounded border-indigo-300 text-indigo-700"
                    />
                    <span>ເປີດລັອກ</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-7 relative">
                    <input
                      type={showInstallCode ? 'text' : 'password'}
                      value={newInstallCode}
                      onChange={(e) => setNewInstallCode(e.target.value)}
                      placeholder={
                        evaluated.hasInstallCode
                          ? 'ຕັ້ງໄວ້ແລ້ວ (ປ້ອນໃໝ່ຖ້າຕ້ອງການປ່ຽນ)...'
                          : 'ຕັ້ງລະຫັດລັບອະນຸຍາດຕິດຕັ້ງແອັບ...'
                      }
                      className="w-full px-3 py-2 pr-9 text-xs bg-white border border-indigo-200 rounded-xl"
                    />
                    <button
                      type="button"
                      onClick={() => setShowInstallCode((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showInstallCode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownloadInstallLockJson()}
                    className="sm:col-span-5 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>ດາວໂຫຼດຟາຍລັອກຕິດຕັ້ງ</span>
                  </button>
                </div>
                <p className="text-[10px] text-indigo-900/75">
                  * ນຳຟາຍ <code className="font-mono">installLockConfig.json</code> ທີ່ດາວໂຫຼດໄປວາງແທນໃນໂຟລເດີ <code className="font-mono">src/lib/</code> ກ່ອນແຈກຢາຍຟາຍຕິດຕັ້ງ (ເກັບສະເພາະຄ່າ Hash ບໍ່ມີລະຫັດຈິງໃນຟາຍ).
                </p>
              </div>

              {/* Change Creator Passcode (Optional) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowChangePass((v) => !v)}
                  className="text-xs font-bold text-slate-700 hover:text-teal-800 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{showChangePass ? 'ເຊື່ອງຊ່ອງປ່ຽນລະຫັດຜູ້ສ້າງ' : 'ປ່ຽນລະຫັດຜູ້ສ້າງ (ທາງເລືອກ)'}</span>
                </button>
                {showChangePass && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="password"
                      value={changePass1}
                      onChange={(e) => setChangePass1(e.target.value)}
                      placeholder="ລະຫັດຜູ້ສ້າງໃໝ່ (ຢ່າງໜ້ອຍ 4 ຕົວ)"
                      className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                    />
                    <input
                      type="password"
                      value={changePass2}
                      onChange={(e) => setChangePass2(e.target.value)}
                      placeholder="ຢືນຢັນລະຫັດຜູ້ສ້າງໃໝ່"
                      className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                    />
                  </div>
                )}
              </div>

              {saveError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                  {saveError}
                </div>
              )}
              {saveSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{saveSuccess}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  {onPreviewWarning && mode === 'trial' && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalOpen(false);
                        onPreviewWarning();
                      }}
                      className="px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                    >
                      ທົດສອບໜ້າແຈ້ງເຕືອນ
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={closeUpgradeModal}
                    className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-xl text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    ປິດ
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white rounded-xl disabled:opacity-60 cursor-pointer shadow-xs"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{saving ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກການປັບປຸງລະບົບ'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </DraggableModal>
    </div>
  );
}

/* ============================================================================
 * 1. WARNING POPUP (ຮອດວັນເຕືອນ: ກົດຮັບຊາບແລ້ວຍັງໃຊ້ງານຕໍ່ໄດ້)
 * ========================================================================== */
export function LicenseWarningModal({
  open,
  evaluated,
  onAcknowledge,
  onGoToUpgrade,
}: {
  open: boolean;
  evaluated: EvaluatedLicenseState;
  onAcknowledge: () => void;
  onGoToUpgrade?: () => void;
}) {
  if (!open) return null;
  return (
    <DraggableModal
      open={open}
      onClose={onAcknowledge}
      title="ແຈ້ງເຕືອນອາຍຸການໃຊ້ງານລະບົບ"
      subtitle="ກະລຸນາກວດສອບກຳນົດເວລາຕໍ່ອາຍຸແອັບ"
      icon={<AlertTriangle className="w-5 h-5 text-amber-600" />}
      maxWidthClass="max-w-md"
      headerClassName="bg-gradient-to-r from-amber-50 via-white to-orange-50"
      allowWhenLicenseExpired
    >
      <div className="p-5 sm:p-6 space-y-4" data-license-allow="true">
        <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-2 text-center">
          <div className="text-xs font-semibold text-amber-900">
            ໃຊ້ງານໄປແລ້ວ <span className="font-mono font-bold">{evaluated.daysUsed}</span> /{' '}
            <span className="font-mono font-bold">{evaluated.durationDays}</span> ວັນ
          </div>
          <div className="text-2xl font-extrabold text-amber-950 font-mono">
            ຍັງເຫຼືອອີກ {evaluated.daysRemaining} ວັນ
          </div>
          <div className="text-xs text-amber-900">
            ວັນທີໝົດອາຍຸ: <strong className="font-mono">{evaluated.expiryDate}</strong>
          </div>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed text-center">
          ທ່ານຍັງສາມາດກົດ <strong>&quot;ຮັບຊາບ &amp; ໃຊ້ງານຕໍ່&quot;</strong> ເພື່ອນຳໃຊ້ລະບົບໄດ້ຕາມປົກກະຕິ. ເມື່ອຄົບກຳນົດວັນໝົດອາຍຸ ລະບົບຈະລັອກອັດຕະໂນມັດຈົນກວ່າຈະໄດ້ຮັບການຕໍ່ອາຍຸ.
        </p>

        {evaluated.contactInfo && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-center font-medium text-teal-900">
            {evaluated.contactInfo}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
          {onGoToUpgrade && (
            <button
              type="button"
              onClick={onGoToUpgrade}
              className="px-3.5 py-2 rounded-xl border border-teal-300 bg-teal-50 text-teal-900 text-xs font-bold hover:bg-teal-100 cursor-pointer"
            >
              ໄປໜ້າປັບປຸງລະບົບ
            </button>
          )}
          <button
            type="button"
            onClick={onAcknowledge}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            ຮັບຊາບ &amp; ໃຊ້ງານຕໍ່
          </button>
        </div>
      </div>
    </DraggableModal>
  );
}

/* ============================================================================
 * 2. EXPIRED ERROR / LOCK MODAL (ໝົດອາຍຸ: ກົດປຸ່ມໃດກໍເດັ້ງແຈ້ງເຕືອນນີ້)
 * ========================================================================== */
export function LicenseExpiredAlertModal({
  open,
  evaluated,
  onClose,
  onGoToSettingsAbout,
}: {
  open: boolean;
  evaluated: EvaluatedLicenseState;
  onClose: () => void;
  onGoToSettingsAbout: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      data-license-allow="true"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border-2 border-rose-300 shadow-2xl overflow-hidden"
        data-license-allow="true"
      >
        <div className="px-5 py-4 bg-gradient-to-r from-rose-600 to-red-700 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <div>
              <div className="text-sm font-extrabold">ERROR — ໝົດອາຍຸການໃຊ້ງານ</div>
              <div className="text-[11px] text-rose-100">System License Expired</div>
            </div>
          </div>
          <button
            type="button"
            data-license-allow="true"
            onClick={onClose}
            className="p-1 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            aria-label="ປິດ"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-700">
            <Lock className="w-7 h-7" />
          </div>

          <div className="space-y-1.5">
            <h3 className="text-base font-extrabold text-rose-900">
              ບໍ່ສາມາດໃຊ້ການໄດ້ ຈົ່ງຕໍ່ອາຍຸແອັບ
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              ລະບົບໄດ້ຄົບກຳນົດອາຍຸການໃຊ້ງານ{' '}
              <strong className="font-mono text-slate-900">{evaluated.durationDays} ວັນ</strong>{' '}
              (ໝົດອາຍຸວັນທີ <strong className="font-mono text-rose-700">{evaluated.expiryDate}</strong>).
              ປຸ່ມການໃຊ້ງານທັງໝົດຖືກລັອກຊົ່ວຄາວ.
            </p>
          </div>

          {evaluated.clockRollbackDetected && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] font-semibold text-amber-900">
              ກວດພົບການປັບເວລາຄອມພິວເຕີຖອຍຫຼັງ — ລະບົບຍັງຄົງລັອກຕາມວັນທີລ່າສຸດ.
            </div>
          )}

          {evaluated.contactInfo && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-teal-900">
              {evaluated.contactInfo}
            </div>
          )}

          <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-3 text-[11px] text-teal-950 leading-relaxed">
            ສຳລັບຜູ້ສ້າງ: ສາມາດເຂົ້າ <strong>ຕັ້ງຄ່າ ➔ ກ່ຽວກັບລະບົບ ➔ ປັບປຸງລະບົບ</strong> ແລ້ວປ້ອນລະຫັດຜູ້ສ້າງເພື່ອຕໍ່ອາຍຸໃໝ່ໄດ້ທັນທີ.
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              data-license-allow="true"
              onClick={onGoToSettingsAbout}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>ໄປທີ່ ຕັ້ງຄ່າ ➔ ປັບປຸງລະບົບ</span>
            </button>
            <button
              type="button"
              data-license-allow="true"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              ປິດໜ້າຕ່າງ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. ANTI-PIRACY INSTALL ACTIVATION GATE (ປ້ອງກັນການລັກຕິດຕັ້ງເອງໃສ່ຖານໃໝ່)
 * ========================================================================== */
export function InstallActivationGateModal({
  open,
  licenseDoc,
  isAdmin,
  uid,
  onSignOut,
}: {
  open: boolean;
  licenseDoc: SystemLicenseDoc | null;
  isAdmin: boolean;
  uid: string;
  onSignOut: () => void;
}) {
  const [installCode, setInstallCode] = useState('');
  const [creatorPass, setCreatorPass] = useState('');
  const [initialDays, setInitialDays] = useState(30);
  const [initialMode, setInitialMode] = useState<LicenseMode>('trial');
  const [showCode, setShowCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setInstallCode('');
      setCreatorPass('');
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const projectId = getCurrentProjectId();

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isAdmin) {
      setError('ຕ້ອງເຂົ້າສູ່ລະບົບດ້ວຍບັນຊີ Admin ກ່ອນຈຶ່ງສາມາດອະນຸຍາດການຕິດຕັ້ງໄດ້');
      return;
    }
    if (!installCode.trim()) {
      setError('ກະລຸນາປ້ອນລະຫັດລັບອະນຸຍາດຕິດຕັ້ງແອັບຈາກຜູ້ສ້າງ');
      return;
    }
    setBusy(true);
    try {
      const ok = await verifyInstallAuthorizationCode(installCode.trim(), licenseDoc);
      if (!ok) {
        setError('ລະຫັດອະນຸຍາດຕິດຕັ້ງບໍ່ຖືກຕ້ອງ! ບໍ່ອະນຸຍາດໃຫ້ຕິດຕັ້ງ ຫຼື ເປີດໃຊ້ງານແອັບນີ້.');
        return;
      }

      const passSource = creatorPass.trim() || installCode.trim();
      const passSalt = licenseDoc?.creatorPassSalt || generateRandomSaltHex(16);
      const passHash =
        licenseDoc?.creatorPassHash && !creatorPass.trim()
          ? licenseDoc.creatorPassHash
          : await hashSecretPBKDF2(passSource, passSalt);

      const instSalt = licenseDoc?.installCodeSalt || generateRandomSaltHex(16);
      const instHash =
        licenseDoc?.installCodeHash || (await hashSecretPBKDF2(installCode.trim(), instSalt));

      await saveSystemLicense(
        licenseDoc,
        {
          activated: true,
          mode: initialMode,
          startDate: getTodayISO(),
          durationDays: Math.max(1, Math.min(36500, Math.floor(initialDays || 30))),
          warningMode: licenseDoc?.warningMode ?? 'interval',
          warningIntervalDays: licenseDoc?.warningIntervalDays ?? 10,
          warningMaxCount: licenseDoc?.warningMaxCount ?? 3,
          warningSpecificDays: licenseDoc?.warningSpecificDays ?? [20, 25],
          creatorPassHash: passHash,
          creatorPassSalt: passSalt,
          installCodeHash: instHash,
          installCodeSalt: instSalt,
          installLockEnabled: true,
          boundProjectId: projectId,
          contactInfo: licenseDoc?.contactInfo || '',
          lastRenewedNote: `ອະນຸຍາດຕິດຕັ້ງໃໝ່ (${projectId})`,
        },
        uid
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ບໍ່ສາມາດຢືນຢັນການຕິດຕັ້ງໄດ້');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[130] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
      data-license-allow="true"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border-2 border-indigo-300 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-900 via-slate-900 to-teal-900 text-white flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <div className="text-sm font-extrabold">ຢືນຢັນລະຫັດອະນຸຍາດຕິດຕັ້ງແອັບ</div>
            <div className="text-[11px] text-indigo-200">
              ປ້ອງກັນການລັກຕິດຕັ້ງເອງ · Project: <span className="font-mono">{projectId}</span>
            </div>
          </div>
        </div>

        <form onSubmit={(e) => void handleActivate(e)} className="p-6 space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
            ແອັບນີ້ມີລະບົບປ້ອງກັນການລັກຕິດຕັ້ງ. ກະລຸນາປ້ອນ <strong>ລະຫັດລັບອະນຸຍາດຕິດຕັ້ງ</strong> ຈາກຜູ້ສ້າງເພື່ອເປີດໃຊ້ງານເທິງຖານຂໍ້ມູນນີ້.
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ລະຫັດລັບອະນຸຍາດຕິດຕັ້ງ (Install Authorization Code) *
            </label>
            <div className="relative">
              <input
                type={showCode ? 'text' : 'password'}
                required
                autoFocus
                value={installCode}
                onChange={(e) => setInstallCode(e.target.value)}
                placeholder="ປ້ອນລະຫັດອະນຸຍາດຕິດຕັ້ງຈາກຜູ້ສ້າງ..."
                className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-xl"
              />
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ໂໝດເລີ່ມຕົ້ນ</label>
              <select
                value={initialMode}
                onChange={(e) => setInitialMode(e.target.value as LicenseMode)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              >
                <option value="trial">ທົດລອງ / ກຳນົດວັນ</option>
                <option value="permanent">ຖາວອນ</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ຈຳນວນວັນໃຊ້ງານ</label>
              <input
                type="number"
                min={1}
                max={36500}
                disabled={initialMode === 'permanent'}
                value={initialDays}
                onChange={(e) => setInitialDays(Math.max(1, Math.floor(Number(e.target.value) || 30)))}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl disabled:bg-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ລະຫັດຜູ້ສ້າງສຳລັບປຸ່ມ &quot;ປັບປຸງລະບົບ&quot; (ຖ້າວ່າງຈະໃຊ້ລະຫັດດຽວກັນ)
            </label>
            <input
              type="password"
              value={creatorPass}
              onChange={(e) => setCreatorPass(e.target.value)}
              placeholder="ທາງເລືອກ..."
              className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-xl"
            />
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onSignOut}
              className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              ອອກຈາກລະບົບ
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{busy ? 'ກຳລັງຢືນຢັນ...' : 'ຢືນຢັນ & ອະນຸຍາດຕິດຕັ້ງ'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
